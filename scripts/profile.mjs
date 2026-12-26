import {execFileSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const owner = 'kenryalonzo';
const repos = new Map();
const query = `query($owner:String!, $cursor:String) {
  user(login:$owner) {
    repositories(first:100,after:$cursor,privacy:PUBLIC,isFork:false,ownerAffiliations:[OWNER]) {
      nodes { name stargazerCount forkCount isPrivate isFork owner { login } }
      pageInfo {endCursor hasNextPage}
    }
  }
}`;
let cursor;
do {
  const args = ['api','graphql','-f','query='+query,'-f','owner='+owner];
  if (cursor) args.push('-f','cursor='+cursor);
  const response = JSON.parse(execFileSync('gh',args,{timeout:60000}));
  assert(!response.errors);
  const {nodes,pageInfo} = response.data.user.repositories;
  for (const r of nodes) {
    assert(!r.isPrivate && !r.isFork && r.owner.login===owner);
    if (r.name.toLowerCase()===owner) continue;
    assert(Number.isInteger(r.stargazerCount) && Number.isInteger(r.forkCount));
    repos.set(r.name,r);
  }
  if (!pageInfo.hasNextPage) break;
  assert(pageInfo.endCursor && pageInfo.endCursor!==cursor);
  cursor = pageInfo.endCursor;
} while (true);
const list = [...repos.values()];
const sum = key => list.reduce((n,r)=>n+r[key],0);
const report = [
  '<!-- public:start -->',
  '| Dépôts · Repositories | Étoiles · Stars | Forks |',
  '| ---: | ---: | ---: |',
  '| '+list.length+' | '+sum('stargazerCount')+' | '+sum('forkCount')+' |',
  '',
  'Relevé automatique du '+new Date().toISOString().slice(0,10)+' UTC · Public repositories only, excluding forks and this profile.',
  '<!-- public:end -->'
].join('\n');
const file = new URL('../README.md',import.meta.url);
const before = await readFile(file,'utf8');
const region = /<!-- public:start -->[\s\S]*?<!-- public:end -->/g;
assert.equal(before.match(region)?.length,1);
const after = before.replace(region,report);
if (before !== after) await writeFile(file,after);
console.log(report);
