import {execFileSync} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const owner = 'kenryalonzo';
const repos = new Map();
const query = `query($owner:String!, $cursor:String) {
  user(login:$owner) {
    repositories(first:100,after:$cursor,privacy:PUBLIC,isFork:false,ownerAffiliations:[OWNER]) {
      totalCount
      nodes { name primaryLanguage { name } stargazerCount forkCount isPrivate isFork owner { login } }
      pageInfo {endCursor hasNextPage}
    }
  }
}`;
let cursor, expected;
const seen = new Set();
do {
  const args = ['api','graphql','-f','query='+query,'-f','owner='+owner];
  if (cursor) args.push('-f','cursor='+cursor);
  const response = JSON.parse(execFileSync('gh',args,{timeout:60000}));
  assert(!response.errors);
  const {nodes,pageInfo,totalCount} = response.data.user.repositories;
  expected ??= totalCount;
  assert.equal(totalCount,expected);
  assert(Number.isSafeInteger(expected) && expected>0);
  for (const r of nodes) {
    assert(!r.isPrivate && !r.isFork && r.owner.login===owner);
    assert(!seen.has(r.name));
    seen.add(r.name);
    if (r.name.toLowerCase()===owner) continue;
    assert(Number.isInteger(r.stargazerCount) && Number.isInteger(r.forkCount));
    repos.set(r.name,r);
  }
  if (!pageInfo.hasNextPage) break;
  assert(pageInfo.endCursor && pageInfo.endCursor!==cursor);
  cursor = pageInfo.endCursor;
} while (true);
assert.equal(seen.size,expected);
const list = [...repos.values()];
const sum = key => list.reduce((n,r)=>n+r[key],0);
const languages = new Map();
for (const repo of list) {
  const lang = repo.primaryLanguage?.name || '—';
  languages.set(lang, (languages.get(lang) || 0) + 1);
}
const top = [...languages].sort(([a,x],[b,y])=> y-x || a.localeCompare(b,'en'))
  .slice(0,4).map(([name,n])=>name+' × '+n).join(' · ');
assert(!/[|\r\n<>]/.test(top));
const date = new Date().toISOString().slice(0,10);
const month = date.slice(0,7);
const path = 'journal/'+month+'.md';
const archive = new URL('../'+path, import.meta.url);
const file = new URL('../README.md',import.meta.url);
const before = await readFile(file,'utf8');
const region = /<!-- public:start -->[\s\S]*?<!-- public:end -->/g;
assert.equal(before.match(region)?.length,1);
const header = [
  '# Journal · '+month,
  '',
  '[Profil / Profile](../README.md)',
  '',
  'Relevés automatiques en UTC. Seuls les dépôts publics personnels sont comptés, hors forks et dépôt de profil. Les langages indiquent le nombre de dépôts par langage principal.',
  '',
  'Automated UTC snapshots of public repositories, excluding forks and the profile. Language counts use each repository’s primary language. These numbers measure the portfolio, not hours worked.',
  '',
  '| Date | Dépôts · Repos | Étoiles · Stars | Forks | Langages · Languages |',
  '| --- | ---: | ---: | ---: | --- |',
  ''
].join('\n');
const previous = await readFile(archive,'utf8').catch(e=>{
  if (e.code==='ENOENT') return header;
  throw e;
});
assert(previous.startsWith(header) && previous.endsWith('\n'));
const rows = previous.slice(header.length).trimEnd().split('\n').filter(Boolean);
const stats = [list.length,sum('stargazerCount'),sum('forkCount')].join(' | ');
const row = '| '+date+' | '+stats+' | '+top+' |';
const latest = rows[0]?.split(' | ')[0].slice(2);
if (latest) assert(latest <= date);
if (latest === date) rows.shift();
assert(!rows.some(line=>line.startsWith('| '+date+' |')));
const journal = header+[row,...rows].join('\n')+'\n';
const report = [
  '<!-- public:start -->',
  '| Dépôts · Repositories | Étoiles · Stars | Forks |',
  '| ---: | ---: | ---: |',
  '| '+stats+' |',
  '',
  '**Langages principaux · Top languages**　'+top,
  '',
  '[Journal / Daily log]('+path+') · [Archives](journal/) · '+date+' UTC',
  '',
  'Relevé automatique par GitHub Actions · Automated snapshot of public repositories, excluding forks and this profile.',
  '<!-- public:end -->'
].join('\n');
const after = before.replace(region,()=>report);
await mkdir(new URL('../journal/',import.meta.url),{recursive:true});
if (previous!==journal) await writeFile(archive,journal);
if (before!==after) await writeFile(file,after);
console.log(date,stats);
