#!/bin/sh
# Validates the v2 example service description (PLAN.md, phase 0) against CPRMV 0.4.4,
# CPSV-AP 3.2.0 and the editor's own proposal shapes, and checks each run gives the number
# of results expected. Exits non-zero if one does not.
#
# Requires pyshacl (pip install pyshacl), and rdflib for the python3 on PATH (pyshacl brings it).
# Run from anywhere: ./examples/v2/validate.sh
#
# The results expected besides 0, both in the CPRMV run:
#   - cprmv:hasPartShape: the catalog lists a cpsv:PublicService, and in 0.4.4 the range of
#     cprmv:hasPart is cprmv:Rule. This is the proposal of PLAN.md, section 6.1.
#   - cprmv:id missing on the list node of cprmv:hasPart: CPRMV's own open issue #72, which
#     its test.sh expects for every ruleset with parts.

cd "$(dirname "$0")" || exit 1

failed=0

# check <expected results> <description> <shapes> <pyshacl options> -- <data file>...
check() {
  expected=$1
  description=$2
  shapes=$3
  shift 3
  options=""
  while [ "$1" != "--" ]; do
    options="$options $1"
    shift
  done
  shift
  echo "$description: expecting $expected result(s)"
  # shellcheck disable=SC2086 # options are split on purpose
  report=$(pyshacl -s "$shapes" $options -f human "$@")
  if echo "$report" | grep -q '^Conforms: True'; then
    found=0
  else
    found=$(echo "$report" | sed -n 's/^Results (\([0-9]*\)):.*/\1/p')
  fi
  if [ "$found" = "$expected" ]; then
    echo "  ok"
  else
    echo "$report"
    echo "  FAILED: ${found:-no report} result(s), expected $expected"
    failed=1
  fi
}

# CPRMV core. The kinds of RuleMethod are data (SKOS concepts) in cprmv.ttl, so it is passed
# as data too, as CPRMV's own test.sh does. The catalog's method goes in on its own: cprmvp.ttl
# is left out, see git-service-repository-method.ttl.
check 2 "CPRMV 0.4.4 core" shapes/cprmv-0.4.4.shacl.ttl \
  -e shapes/cprmv-0.4.4.ttl -i both -- \
  service-description.ttl git-service-repository-method.ttl shapes/cprmv-0.4.4.ttl

# CPSV-AP. context.ttl types what the example only points at (see that file).
check 0 "CPSV-AP 3.2.0" shapes/cpsv-ap-3.2.0-SHACL.ttl -- \
  service-description.ttl context.ttl cprmvp.ttl

# The editor's own conventions and the proposed terms.
check 0 "CPSV editor proposals" cprmvp.shacl.ttl -- \
  service-description.ttl cprmvp.ttl

# organisation.ttl of the prototype's service model package, for the example: the organisation
# as CPOV, against the PublicOrganisation shapes of CPSV-AP.
check 0 "Generated organisation.ttl, CPSV-AP 3.2.0" shapes/cpsv-ap-3.2.0-SHACL.ttl -- \
  organisation.generated.ttl organisation-context.ttl

# The prototype's output (src/v2/serialize.test.js keeps it in service-description.generated.ttl)
# must be the same graph as the hand-written example: same triples, blank nodes aside.
echo "Generated example: expecting the same graph as service-description.ttl"
if python3 - service-description.ttl service-description.generated.ttl <<'PY'
import sys
from rdflib import Graph
from rdflib.compare import graph_diff, to_isomorphic

a, b = (to_isomorphic(Graph().parse(f, format="turtle")) for f in sys.argv[1:3])
if a == b:
    sys.exit(0)
_, only_a, only_b = graph_diff(a, b)
for label, g in (("only in the hand-written example", only_a), ("only in the generated file", only_b)):
    for triple in sorted(g):
        print(f"  {label}: {' '.join(t.n3() for t in triple)}")
sys.exit(1)
PY
then
  echo "  ok"
else
  echo "  FAILED: the graphs differ"
  failed=1
fi

exit $failed
