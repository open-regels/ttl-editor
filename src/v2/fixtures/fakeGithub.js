// An in-memory stand-in for GitHub's REST API, for the unit tests of the git publisher
// (publishers/git.js): the suite stays off the network. The real check is a publish to the test
// repository, open-regels/service-repository (PLAN.md, phase 7).

const answer = (status, data) => ({
  ok: status < 400,
  status,
  json: async () => data,
  text: async () => (typeof data === 'string' ? data : JSON.stringify(data)),
});

/**
 * `files` is the default branch's content, path → text. `empty` makes the repository have no
 * commits; `status` answers every call with that status. `pulls` are the open pull requests,
 * as GitHub lists them ({ number, title, head: { ref } }). A test may change `files` and `pulls`
 * between calls, as merges do. Gives { fetchImpl, created, calls, pulls }: `created` is what the
 * publish's tree adds, path → { content, encoding }.
 */
export function fakeGithub({
  files = {},
  empty = false,
  status = null,
  missing = false,
  pulls = [],
} = {}) {
  const created = {};
  const calls = [];
  const blobs = {};
  let count = 0;
  const fetchImpl = async (url, init = {}) => {
    const path = new URL(url).pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method, path, body, headers: init.headers });
    if (status) return answer(status, { message: 'refused' });
    if (method === 'GET' && path === '')
      return missing ? answer(404, {}) : answer(200, { default_branch: 'main' });
    if (path.startsWith('/contents/')) {
      const p = decodeURIComponent(path.slice('/contents/'.length));
      if (p in files) return answer(200, files[p]);
      const names = new Set(
        Object.keys(files)
          .filter((f) => f.startsWith(`${p}/`))
          .map((f) => f.slice(p.length + 1).split('/')[0])
      );
      if (!names.size) return answer(404, { message: 'Not Found' });
      return answer(
        200,
        [...names].map((name) => ({
          name,
          type: files[`${p}/${name}`] === undefined ? 'dir' : 'file',
        }))
      );
    }
    if (path === '/git/ref/heads/main')
      return empty
        ? answer(409, { message: 'Git Repository is empty.' })
        : answer(200, { object: { sha: 'commit0' } });
    if (path === '/git/commits/commit0') return answer(200, { tree: { sha: 'tree0' } });
    if (path === '/git/blobs') {
      const sha = `blob${++count}`;
      blobs[sha] = body;
      return answer(201, { sha });
    }
    if (path === '/git/trees') {
      for (const entry of body.tree) created[entry.path] = blobs[entry.sha];
      return answer(201, { sha: 'tree1' });
    }
    if (path === '/git/commits') return answer(201, { sha: 'commit1' });
    if (path === '/git/refs') return answer(201, { ref: body.ref });
    if (method === 'GET' && path === '/pulls') return answer(200, pulls);
    if (path === '/pulls')
      return answer(201, {
        html_url: 'https://github.com/open-regels/service-repository/pull/1',
        number: 1,
      });
    return answer(404, { message: `the fake does not know ${method} ${path}` });
  };
  return { fetchImpl, created, calls, pulls };
}
