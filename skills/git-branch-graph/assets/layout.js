  const plot=root.querySelector('.gv-graph'),paper=root.querySelector('.gv-paper');
  const {refs,nodes,base,baseId}=data;
  const heads=new Map(),byId=new Map(nodes.map(n=>[n.id,n]));
  const short=h=>h.slice(0,data.digits);
  const scope={remote:data.remote,local:'本地',both:`本地与 ${data.remote}`}[data.scope];
  const date=new Date(data.timestamp),pad=n=>String(n).padStart(2,'0');
  const time=`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const count=refs.length===data.total?refs.length:`${refs.length}/${data.total}`;
  root.querySelector('h3').textContent=`${data.name} / ${scope}`;
  root.querySelector('.gv-head span').textContent=[`${count} 个分支`,`基线 ${base}`,data.cached?'本地缓存':'',data.shallow?'浅克隆，历史不全':'',time].filter(Boolean).join(' · ');
  for(const ref of refs){
    if(!heads.has(ref.id))heads.set(ref.id,[]);
    heads.get(ref.id).push(ref);
  }
  function detail(r){
    const diff=data.shallow?'':` · 相对 ${base} 领先 ${r.ahead}，落后 ${r.behind}`;
    return `${r.label} · ${short(r.id)} · ${r.status}${r.id===baseId?'':diff}`;
  }
  root.querySelector('.sr-only').textContent=refs.map(detail).join('。');
  function svg(tag,attrs,parent,text){
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
    if(text!==undefined)el.textContent=text;
    parent.append(el);return el;
  }
  // First-parent rails are grouped by destination. Place closely linked branches
  // next to each other; a shared head gets one node and several explicit names.
  const lanes=[baseId],colors=new Map([[baseId,'dev']]);
  const pending=[...heads.keys()].filter(h=>h!==baseId);
  const palette=['pure','check','report','screen','rubric','main'];
  const edges=nodes.flatMap(n=>n.parents.map(p=>({a:byId.get(p.id),b:n,skip:p.skip})));
  const links=edges.filter(e=>e.a.owner!==e.b.owner);
  const cost=order=>{
    let sum=Math.abs(order.indexOf(baseId)-(order.length-1)/2)*1.2;
    for(const {a,b} of links){const i=order.indexOf(a.owner),j=order.indexOf(b.owner);if(i>=0&&j>=0)sum+=Math.abs(i-j);}
    return sum;
  };
  let index=0;
  for(const id of pending){
    const options=Array.from({length:lanes.length+1},(_,i)=>[...lanes.slice(0,i),id,...lanes.slice(i)]);
    if(index%2)options.reverse();
    lanes.splice(0,lanes.length,...options.sort((a,b)=>cost(a)-cost(b))[0]);
    const ref=heads.get(id)[0];
    const preferred=ref.isDefault?'main':ref.equivalent?'rubric':!ref.ahead?'pure':ref.common.some(p=>byId.get(baseId).parents.some(e=>e.id===p))?'report':'screen';
    const used=new Set(colors.values());
    colors.set(id,[preferred,...palette].find(c=>!used.has(c))||palette[index%palette.length]);
    index++;
  }
  const shade=(lane,solid=false)=>{
    const c=`var(--${colors.get(lane)})`;
    return `light-dark(color-mix(in srgb,${c} ${solid?54:76}%,var(--foreground)),color-mix(in srgb,${c} ${solid?88:94}%,var(--foreground)))`;
  };
  const lastRank=new Map();let maxRank=0;
  for(const n of nodes){
    n.rank=Math.max((lastRank.get(n.owner)??-1)+1,...n.parents.map(p=>byId.get(p.id).rank+(p.skip?1.75:1)));
    lastRank.set(n.owner,n.rank);maxRank=Math.max(maxRank,n.rank);
  }
  const ordered=[...nodes].sort((a,b)=>a.rank-b.rank);
  const ctx=document.createElement('canvas').getContext('2d');
  function lines(text,limit,font){
    ctx.font=font;
    const result=[];let row='';
    for(const char of text){if(row&&ctx.measureText(row+char).width>limit-5){result.push(row);row='';}row+=char;}
    result.push(row);return result;
  }
  let previous=0;
  function draw(){
    const w=Math.floor(paper.getBoundingClientRect().width);
    if(w<=0||previous===w)return;previous=w;
    const font=w<540?12.5:w<660?13.5:15;
    const face=getComputedStyle(plot).fontFamily;
    ctx.font=`650 ${font}px ${face}`;
    const natural=Math.max(168,...refs.map(r=>ctx.measureText(r.label).width+12));
    let textWidth=Math.min(natural,w*.41),right=w-textWidth-32;
    const vertical=w<530||maxRank*14>right-24;
    if(vertical){right=Math.min(w*.4,Math.max(62,lanes.length*15));textWidth=w-right-32;}
    const sizes=new Map();
    for(const [lane,names] of heads){
      let h=0;const rows=[];
      for(const r of names){
        const name=lines(r.label,textWidth,`650 ${font}px ${face}`);
        const status=vertical ? r.status.replace(/(\d+) 个提交未合入/,'未合入 $1') : r.status;
        const desc=lines(`${short(r.id)} · ${status}`,textWidth,`400 12px ${face}`);
        rows.push({name,desc,r});h+=name.length*19+desc.length*17+4;
      }
      sizes.set(lane,{rows,h});
    }
    let height=10;
    if(vertical){
      for(const n of ordered){
        const prev=Math.max(0,...n.parents.map(p=>byId.get(p.id).y+(p.skip?36:20)));
        const half=heads.has(n.id)?sizes.get(n.id).h/2+6:10;
        n.y=Math.max(height+half,prev);
        n.x=lanes.length===1?right/2:14+(right-14)*lanes.indexOf(n.owner)/(lanes.length-1);
        height=n.y+half;
      }
    }else{
      for(const lane of lanes){
        const band=sizes.get(lane).h+18;
        for(const n of nodes)if(n.owner===lane){
          n.y=height+band/2;
          n.x=maxRank===0?right*.5:20+(right-20)*n.rank/maxRank;
        }
        height+=band;
      }
    }
    height+=10;
    plot.setAttribute('viewBox',`0 0 ${w} ${height}`);
    root.querySelector('.gv-order').textContent=vertical?'旧 ↓ 新':'旧 → 新';
    const scene=document.createDocumentFragment(),rails=svg('g',{},scene),marks=svg('g',{},scene),labels=svg('g',{},scene);
    function gap(x,y,c,angle,scale=1){
      const g=svg('g',{transform:`translate(${x} ${y}) rotate(${angle}) scale(${scale})`,color:c},marks);
      svg('rect',{x:-5,y:-5,width:10,height:10,fill:'var(--paper)'},g);
      svg('path',{d:'M-5 5L0 -5M0 5L5 -5',stroke:'currentColor','stroke-width':1.65},g);
    }
    const curves=edges.slice().sort((a,b)=>Number(a.a.owner!==a.b.owner)-Number(b.a.owner!==b.b.owner));
    for(const {a,b,skip} of curves){
      const cross=a.owner!==b.owner,dx=b.x-a.x,dy=b.y-a.y;
      const color=shade(cross&&b.merge?a.owner:b.owner);
      let d=`M${a.x} ${a.y}`;
      const k=.47;
      d+=!cross?`L${b.x} ${b.y}`:vertical?`C${a.x} ${a.y+dy*k} ${b.x} ${b.y-dy*k} ${b.x} ${b.y}`:`C${a.x+dx*k} ${a.y} ${b.x-dx*k} ${b.y} ${b.x} ${b.y}`;
      if(cross)svg('path',{d,stroke:'var(--paper)','stroke-width':5,fill:'none'},rails);
      svg('path',{d,class:'gv-rail',color},rails);
      if(skip){const angle=Math.atan2(dy*(vertical?1-k:1),dx*(vertical?1:1-k))*180/Math.PI;gap(a.x+dx/2,a.y+dy/2,color,angle);}
    }
    for(const n of nodes){
      const tip=heads.has(n.id),color=shade(n.owner),r=tip?8:5.8,s=tip?3.7:2.8;
      const g=svg('g',{class:'gv-point',transform:`translate(${n.x} ${n.y})`,color,'data-tooltip':`${short(n.id)} · ${n.subject}${n.cut?' · 部分父级历史已省略':''}`},marks);
      svg('circle',{r:tip?11:8,fill:'transparent'},g);
      svg('circle',{class:'gv-ring',r,fill:'var(--paper)',stroke:'currentColor','stroke-opacity':tip ? .76 : .5,'stroke-width':1.65},g);
      if(n.merge)svg('rect',{x:-s,y:-s,width:s*2,height:s*2,transform:'rotate(45)',fill:'currentColor'},g);
      else svg('circle',{r:s,fill:'currentColor'},g);
      if(!tip)continue;
      const {rows,h}=sizes.get(n.id);
      let left=right+15;
      if(!vertical){
        let obstacle=n.x;
        for(const {a,b} of links)if(Math.min(a.y,b.y)<=n.y&&Math.max(a.y,b.y)>=n.y)obstacle=Math.max(obstacle,b.x);
        left=Math.min(left,obstacle+17);
      }
      if(left>n.x+32)svg('path',{d:`M${n.x+11} ${n.y}H${left-6}`,fill:'none',stroke:color,'stroke-opacity':.55,'stroke-dasharray':'2 4'},rails);
      let y=n.y-h/2+15;
      for(const row of rows){
        const g=svg('g',{color:shade(n.id,true),'data-tooltip':detail(row.r)},labels);
        for(const part of row.name){svg('text',{class:'gv-name',x:left,y,'font-size':font},g,part);y+=19;}
        for(const part of row.desc){svg('text',{class:'gv-detail',x:left,y},g,part);y+=17;}
        y+=4;
      }
    }
    plot.replaceChildren(scene);
  }
  draw();new ResizeObserver(draw).observe(paper);
