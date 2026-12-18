#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {parseArgs} = require('node:util');
const {randomBytes} = require('node:crypto');
const str = {type:'string'};
const {values:o} = parseArgs({options:{repo:str, remote:str, scope:{...str,default:'remote'}, base:str,
  only:{...str,multiple:true,default:[]}, out:str, cached:{type:'boolean'}, help:{type:'boolean'}}});
const usage='node graph.cjs --out NEW.html [--repo PATH] [--scope remote|local|both] [--remote origin] [--base dev] [--only NAME ...] [--cached]';
const fail = message => { throw new Error(message); };
const list = text => text.split(/\r?\n/).filter(Boolean);
function git(args, allow=[], input) {
  const p=spawnSync('git',['--no-replace-objects','-c','core.quotePath=false','-c','color.ui=false',...args],{
    cwd:o.repo || process.cwd(),windowsHide:true,encoding:'utf8',timeout:60000,maxBuffer:48*1024*1024,input,
    env:{...process.env, GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0',GIT_PAGER:'cat'}});
  if(p.error) fail(`git ${args[0]}: ${p.error.message}`);
  if(p.status && !allow.includes(p.status)) {
    if(['ls-remote','fetch'].includes(args[0])) fail(`git ${args[0]} 失败：请检查远端、网络与授权。未使用跟踪缓存代替远端。`);
    fail(`git ${args[0]}: ${p.stderr.trim().slice(0,350)}`);
  }
  return p.stdout.replace(/[\r\n]+$/,'');
}
const asset=name=>fs.readFileSync(path.join(__dirname,'..','assets',name),'utf8');
function snapshot(){
  const hasRemote=o.scope!=='local';
  const remotes=hasRemote?list(git(['remote'])):[];
  const remote=hasRemote ? o.remote || (remotes.includes('origin')?'origin':remotes.length===1?remotes[0]:null) : null;
  if(hasRemote && (!remote || !remotes.includes(remote) || remote.startsWith('-'))) fail('用 --remote 指定已配置的远端：'+(remotes.join(', ')||'无可用远端'));
  const current=git(['symbolic-ref','-q','HEAD'],[1]).replace(/^refs\/heads\//,'');
  const refs=[];
  let def='';
  function add(source,name,id){
    if(!name || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(id))fail('无效的 Git 分支或提交 ID。');
    refs.push({source,name,id,qualified:source+'/'+name,label:o.scope==='both'?source+'/'+name:name,
      isDefault:source===remote&&name===def,current:source==='local'&&name===current});
  }
  function readRefs(prefix,source){
    for(const l of list(git(['for-each-ref','--format=%(objectname)%09%(refname)%09%(symref)',prefix]))){
      const [h,ref,sym]=l.split('\t');
      if(!sym && ref.startsWith(prefix))add(source,ref.slice(prefix.length),h);
    }
  }
  if(hasRemote){
    if(remote==='local'&&o.scope==='both')fail('远端名与本地标识 local 重名，请分别查看。');
    if(o.cached){
      const prefix=`refs/remotes/${remote}/`;
      def=git(['symbolic-ref','-q',prefix+'HEAD'],[1]).slice(prefix.length);
      readRefs(prefix,remote);
    }else{
      const listing=list(git(['ls-remote','--symref',remote,'HEAD','refs/heads/*']));
      def=(listing.find(l=>l.startsWith('ref: refs/heads/')&&l.endsWith('\tHEAD'))||'').split('\t')[0].slice(16);
      for(const l of listing){const [h,ref]=l.split('\t');if(ref?.startsWith('refs/heads/'))add(remote,ref.slice(11),h);}
    }
  }
  if(o.scope!=='remote')readRefs('refs/heads/','local');
  if(!refs.length)fail('该范围没有可用的分支。');
  const match=(s)=>{const exact=refs.filter(r=>r.qualified===s);return exact.length?exact:refs.filter(r=>r.name===s)};
  const base=o.base?match(o.base)[0]:(refs.find(r=>r.name==='dev')||refs.find(r=>r.isDefault)||refs.find(r=>r.name==='main')||refs.find(r=>r.name==='master')||refs.find(r=>r.current)||refs[0]);
  if(!base)fail('找不到基线分支：'+o.base);
  const wanted=new Set([base]);
  for(const selector of o.only){const m=match(selector);if(!m.length)fail('找不到分支：'+selector);m.forEach(r=>wanted.add(r));}
  const chosen=o.only.length?[...wanted]:refs;
  if(chosen.length>24) fail(`选中了 ${chosen.length} 个分支，请重复使用 --only 分组查看，每组最多 24 个。`);
  function missing(){
    const input=chosen.map(r=>r.id).join('\n')+'\n';
    const types=list(git(['cat-file','--batch-check=%(objecttype)'],[],input));
    return chosen.filter((_,i)=>types[i]!=='commit');
  }
  const absent=missing();
  if(absent.length){
    if(o.cached||absent.some(r=>r.source==='local'))fail('本地提交对象不全，无法生成准确图表。');
    git(['fetch','--no-tags','--no-prune','--no-write-fetch-head','--no-recurse-submodules','--no-auto-maintenance','--refmap=',remote,...absent.map(r=>'refs/heads/'+r.name)]);
    if(missing().length)fail('查询期间远端发生变更或对象缺失，请重新运行。');
  }
  const shallow=git(['rev-parse','--is-shallow-repository'])==='true';
  const stats=new Map();
  for(const r of chosen){
    if(!stats.has(r.id)){
      const [behind,ahead]=git(['rev-list','--left-right','--count',base.id+'...'+r.id]).split(/\s+/).map(Number);
      const common=list(git(['merge-base','--all',base.id,r.id],[1]));
      let equivalent=false;
      if(!shallow && common.length && ahead>0 && ahead<=15 && behind>0 && behind<=300){
        try{
          const patches=list(git(['cherry',base.id,r.id]));
          equivalent=patches.length===ahead&&patches.every(line=>line.startsWith('- '));
        }catch{ /* 部分克隆可能没有补丁所需的文件对象，不宣称等效。 */ }
      }
      stats.set(r.id,{ahead,behind,common,equivalent});
    }
    Object.assign(r,stats.get(r.id));
    r.status=r===base?'对比基线':r.id===base.id?'与基线相同':shallow?'历史不完整':!r.common.length?'无共同祖先':!r.ahead?'已合入':r.equivalent?'补丁等效':`${r.ahead} 个提交未合入`;
    if(r.isDefault)r.status+=' · 默认';
    if(r.current)r.status+=' · 当前';
  }
  const location=git(['rev-parse','--show-toplevel'],[128])||path.resolve(o.repo||'.');
  let name=path.basename(location);
  if(remote){
    const url=git(['remote','get-url',remote]).split(/[?#]/)[0].replace(/\/+$/,'');
    const last=url.split(/[/:\\]/).pop().replace(/\.git$/,'');
    if(last&&!last.includes('@'))name=last;
  }
  return {name,scope:o.scope,remote,cached:!!o.cached,shallow,base:base.label,baseId:base.id,refs:chosen,total:refs.length};
}

// Branch names belong to tips, not to every historical commit. Trace first-parent
// rails, then restore real paths to merge bases, including second-parent merges.
function graph(data){
  const heads=[...new Set([data.baseId,...data.refs.map(r=>r.id)])];
  const raw=list(git(['log','--no-color','--no-show-signature','--no-decorate','--no-notes','--no-patch','--topo-order','-n','18000','--format=%H%x00%P%x00%ct%x00%s',...heads,'--']));
  const log=new Map();
  for(const line of raw){const [id,p,t,subject]=line.split('\0');log.set(id,{id,parents:p?p.split(' '):[],time:Number(t),subject:(subject||'').slice(0,240)});}
  if(heads.some(h=>!log.has(h)))fail('分支跨度过大，请使用 --only 缩小范围。');
  const tips=new Set(heads),owner=new Map(),chains=new Map(),needed=new Set(heads),anchors=new Set(heads);
  const order=[data.baseId,...heads.slice(1).sort((a,b)=>log.get(a).time-log.get(b).time)];
  for(const tip of order){
    const lane=[];let h=tip;
    while(log.has(h)){
      if(h!==tip&&(tips.has(h)||owner.has(h))){needed.add(h);needed.add(lane.at(-1));break;}
      owner.set(h,tip);lane.push(h);h=log.get(h).parents[0];
    }
    chains.set(tip,lane);
    lane.slice(0,heads.length===1?9:3).forEach(id=>needed.add(id));
  }
  // Find proof paths; do not draw a guessed direct edge to a merge base.
  function connect(from,target){
    if(from===target)return;
    const q=[from],child=new Map([[from,null]]);
    for(let i=0;i<q.length&&!child.has(target);i++){
      for(const p of log.get(q[i]).parents){if(!log.has(p)||child.has(p))continue;child.set(p,q[i]);q.push(p);}
    }
    if(!child.has(target))fail('共同祖先超出了 18000 条提交的绘图范围，请缩小分支范围或检查仓库历史。');
    for(let h=target;h;h=child.get(h))needed.add(h);
    anchors.add(target);
  }
  for(const r of data.refs)for(const h of r.common){connect(data.baseId,h);connect(r.id,h);}
  for(const chain of chains.values()){
    let end=chain.findLastIndex(h=>needed.has(h));
    for(let i=0;i<=end;i++)needed.add(chain[i]);
  }
  // The log is child-before-parent. Unowned intermediary nodes are side paths,
  // never extra branch labels. Retain actual forks and joins when folding.
  const nodes=[...log.values()].filter(n=>needed.has(n.id));
  const children=new Map(nodes.map(n=>[n.id,[]]));
  for(const n of nodes){
    n.links=n.parents.filter(p=>needed.has(p));
    for(const p of n.links)children.get(p).push(n.id);
    if(!owner.has(n.id))owner.set(n.id,owner.get(children.get(n.id)[0])||data.baseId);
  }
  const keep=new Set(anchors);
  for(const n of nodes){
    const h=n.id,kids=children.get(h);
    if(n.links.length!==1||kids.length!==1||owner.get(h)!==owner.get(kids[0]))keep.add(h);
  }
  // Preserve short runs at the tips without crowding the topology.
  for(const chain of chains.values())for(const h of chain.slice(0,heads.length===1?9:3))if(needed.has(h))keep.add(h);
  for(const n of nodes){if(keep.size>=Math.max(24,heads.length*4))break;if(!keep.has(n.id)&&children.get(n.id).some(h=>keep.has(h)))keep.add(n.id);}
  const result=[];
  for(const n of nodes.reverse()){
    if(!keep.has(n.id))continue;
    const parents=n.links.map(h=>{let skip=0;while(!keep.has(h)){h=log.get(h).links[0];skip++;}return {id:h,skip};});
    result.push({id:n.id,owner:owner.get(n.id),merge:n.parents.length>1,subject:n.subject,parents,cut:n.parents.length>n.links.length});
  }
  if(result.length>260)fail('交叉合并太密，请使用 --only 缩小绘图范围。');
  let digits=8;while(new Set(result.map(n=>n.id.slice(0,digits))).size<result.length)digits++;
  data.digits=digits;data.nodes=result;
}
function main(){
  if(o.help)return console.log(usage);
  if(!o.out||!o.out.endsWith('.html')||!['local','remote','both'].includes(o.scope)||o.cached&&o.scope==='local')fail(usage);
  if(fs.existsSync(o.out))fail('输出已存在，请指定新的文件名。');
  const data=snapshot();graph(data);
  data.timestamp=new Date().toISOString();
  const root='git-tracks-'+randomBytes(6).toString('hex');
  const safe=JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,ch=>'\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0'));
  const html=asset('graph.html').replace('/*RENDER*/',()=>asset('layout.js')).replaceAll('git-graph-root',root).replace('/*SNAPSHOT*/',()=>safe);
  if(Buffer.byteLength(html)>990000)fail('数据过多，请缩小绘图范围。');
  fs.writeFileSync(o.out,html,{flag:'wx',encoding:'utf8'});
  const {nodes,...summary}=data;
  console.log(JSON.stringify({...summary,nodes:nodes.length,output:path.resolve(o.out)},null,2));
}
try{main();}catch(e){console.error(e.message);process.exitCode=1;}
