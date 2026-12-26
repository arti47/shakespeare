#!/usr/bin/env node
/* Kindle edition: one EPUB 3 with all 36 First Folio plays and the app's modern English.
   node tools/kindle/build.js [--out file.epub] [--only slug,slug]
   Reads every <slug>/play.js and PLAYS from index.html. Covers come from tools/kindle/out/covers/
   (made by covers.js; optional) and the book cover from tools/kindle/cover.jpg (optional).
   No npm deps. See tools/kindle/README.md. */
"use strict";
const fs=require("fs"),path=require("path"),zlib=require("zlib"),crypto=require("crypto");
const ROOT=path.resolve(__dirname,"../.."),HERE=__dirname;
const arg=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:null};
/* --play <slug>: a book of one play (its cloth cover, its own title), else the complete edition */
const SOLO=arg("--play");
const OUT=path.resolve(arg("--out")||path.join(HERE,"out",SOLO?SOLO+".epub":"shakespeare-folio.epub"));
const ONLY=SOLO?[SOLO]:(arg("--only")||"").split(",").filter(Boolean);

/* 1623 First Folio order (CLAUDE.md, Folio genres) */
const FOLIO={
 Comedies:["tempest","two-gentlemen","merry-wives","measure-for-measure","comedy-of-errors","much-ado","loves-labours-lost","midsummer","merchant-of-venice","as-you-like-it","taming-of-the-shrew","alls-well","twelfth-night","winters-tale"],
 Histories:["king-john","richard-ii","henry-iv-part-1","henry-iv-part-2","henry-v","henry-vi-part-1","henry-vi-part-2","henry-vi-part-3","richard-iii","henry-viii"],
 Tragedies:["troilus-and-cressida","coriolanus","titus-andronicus","romeo-and-juliet","timon-of-athens","julius-caesar","macbeth","hamlet","king-lear","othello","antony-and-cleopatra","cymbeline"]};

const idx=fs.readFileSync(path.join(ROOT,"index.html"),"utf8");
const PLAYS=JSON.parse(idx.match(/const PLAYS=(\[.*?\]);\n/s)[1]);
const PBY=Object.fromEntries(PLAYS.map(p=>[p.id,p]));
const all=Object.values(FOLIO).flat();
if(all.length!==36||new Set(all).size!==36)throw new Error("FOLIO must list 36 distinct plays");
for(const id of all)if(!PBY[id])throw new Error("not in PLAYS: "+id);
for(const p of PLAYS)if(!all.includes(p.id))throw new Error("PLAYS id missing from FOLIO order: "+p.id);

const esc=s=>String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const title=w=>String(w||"").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()).replace(/(.) (Of|And|The) /g,(m,a,b)=>a+" "+b.toLowerCase()+" ");
/* CFG titles may hold markup (A&C h1 has a <span>): plain text for the book */
const plain=s=>String(s||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
const ROM=["","I","II","III","IV","V","VI","VII","VIII","IX","X"];
const fromRoman=r=>{const v={I:1,V:5,X:10,L:50};let n=0;for(let i=0;i<r.length;i++){const a=v[r[i]],b=v[r[i+1]]||0;n+=a<b?-a:a}return n};
const letters=s=>String(s).toLowerCase().replace(/[^a-z]/g,"");

function loadPlay(id){
  const src=fs.readFileSync(path.join(ROOT,id,"play.js"),"utf8");
  return new Function(src+";return {CFG,DATA,STUDY,PARTS,QUOTES,EX};")();
}

/* verse or prose: same test as reader.js PROSE */
function isProse(sp){const L=sp.lines.map(l=>l.replace(/^~/,"").replace(/\[[^\]]*\]\s*/g,""));if(L.length<2)return false;
  const low=L.slice(1).filter(l=>/^[a-z]/.test(l)).length,long=L.filter(l=>l.length>62).length;return low/(L.length-1)>=.5||long>=Math.max(1,L.length/3)}

/* inline text: [directions] in italic, glossary words as popup links */
function inline(t,gl){
  const parts=[];let i=0;const re=/\[([^\]]*)\]/g;let m;
  while((m=re.exec(t))){if(m.index>i)parts.push([0,t.slice(i,m.index)]);parts.push([1,m[1]]);i=re.lastIndex}
  if(i<t.length)parts.push([0,t.slice(i)]);
  return parts.map(([k,s])=>k?`<i class="dir">${esc(s)}</i>`:gl?gl(s):esc(s)).join("");
}

function buildPlay(n,id){
  const P=loadPlay(id),meta=PBY[id],C=Object.fromEntries(Object.entries(P.CFG).map(([k,v])=>[k,typeof v==="string"?plain(v):v])),S=P.STUDY||{},EX=P.EX||{},PARTS=P.PARTS||{};
  const pre="p"+String(n).padStart(2,"0");
  /* scenes */
  const scenes=[];let cur=null;
  for(const d of P.DATA){if(d.t==="scene"){cur={act:d.act,scn:d.scene,loc:d.loc,items:[]};scenes.push(cur)}else if(cur)cur.items.push(d)}
  scenes.forEach(s=>{s.sc=fromRoman(String(s.scn));s.id="a"+s.act+"s"+s.sc});
  const sName=s=>s.act===0?`Induction, Scene ${s.sc}`:`Act ${s.act}, Scene ${s.sc}`;
  /* key quotes: speech id -> [{text,note}] */
  const KQ={};for(const q of (P.QUOTES||{}).quotes||[])(KQ[q.id]=KQ[q.id]||[]).push(q);
  const gloss=Object.entries(S.gloss||{}).filter(([w])=>w&&w.length>1);
  const files=[],nav=[];
  /* title page */
  const tf=`${pre}-title.xhtml`,coverImg=fs.existsSync(path.join(HERE,"out","covers",id+".jpg"))?`covers/${id}.jpg`:null;
  const groups={};for(const c of S.chars||[]){(groups[c.group||"Others"]=groups[c.group||"Others"]||[]).push(c)}
  const first=s=>{const m=String(s||"").match(/^.*?[.!?](?=\s|$)/);return m?m[0]:String(s||"")};
  files.push({name:tf,title:meta.title,body:`
${coverImg?`<div class="plcov"><img src="${coverImg}" alt="${esc(meta.title)}"/></div>`:""}
<section class="tpage" epub:type="titlepage">
<p class="tpre">${esc(C.pre||meta.pre||"")}</p>
<h1 id="${pre}">${esc(C.h1||meta.title)}</h1>
${C.post?`<p class="tpost">${esc(C.post)}</p>`:""}
<p class="trule">❦</p>
<p class="tmeta">${esc(meta.kind||"")} · ${esc(meta.year||"")}</p>
<p class="blurb">${esc(meta.blurb||"")}</p>
</section>
<section class="cast">
<h2>The persons of the play</h2>
${Object.entries(groups).map(([g,cs])=>`<h3>${esc(g)}</h3>${cs.map(c=>`<p class="ci"><span class="cn">${esc(c.name)}</span> ${esc(first(c.desc))}</p>`).join("")}`).join("\n")}
</section>`});
  const playNav={label:meta.pre&&/Part/.test(meta.pre)?meta.pre.replace(/ of$/,"")+" "+meta.title:meta.title,href:tf,kids:[]};
  playNav.label=(C.pre&&/Part/.test(C.pre)?C.pre.replace(/^The /,"").replace(/ of$/,"")+" ":"")+(C.h1||meta.title);
  let actNav=null;
  scenes.forEach((s,k)=>{
    const sf=`${pre}-${s.id}.xhtml`,ss=S.scenes&&S.scenes[s.id]||{},prev=scenes[k-1],ps=prev&&S.scenes&&S.scenes[prev.id]||{};
    if(!actNav||actNav.act!==s.act){actNav={act:s.act,label:s.act===0?"Induction":"Act "+s.act,href:sf,kids:[]};playNav.kids.push(actNav)}
    actNav.kids.push({label:sName(s),href:sf});
    const who=[];s.items.forEach(i=>{if(i.t==="sp"&&i.who&&!who.includes(i.who))who.push(i.who)});
    const qs=ss.quiz||[],preQ=qs.length?qs[(s.act*7+s.sc)%qs.length].q:"";
    const sofar=k===0?((EX.intro||[])[0]?[EX.intro[0]]:[]):(ps.key||[]);
    /* glossary: first use in this scene */
    const gUsed=new Set(),gList=[];let gn=0;
    const glf=txt=>{let out="",rest=txt;
      while(rest){let best=null;
        for(const [w] of gloss){if(gUsed.has(w))continue;const r=new RegExp("(^|[^A-Za-z'])("+w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+")(?![A-Za-z])","i");const m=r.exec(rest);
          if(m){const at=m.index+m[1].length;if(!best||at<best.at)best={at,len:m[2].length,w}}}
        if(!best){out+=esc(rest);break}
        gUsed.add(best.w);gn++;const gid=`g${s.id}-${gn}`;gList.push([gid,best.w,S.gloss[best.w]]);
        out+=esc(rest.slice(0,best.at))+`<a class="gl" id="r${gid}" epub:type="noteref" href="#${gid}">${esc(rest.slice(best.at,best.at+best.len))}</a>`;
        rest=rest.slice(best.at+best.len)}
      return out};
    const crib=[];
    const body=s.items.map(it=>{
      if(it.t==="sd")return `<p class="sd">${esc(it.text)}</p>`;
      if(it.t!=="sp")return "";
      const kq=KQ[it.id]||[],L=it.lines,mark=new Set();
      for(const q of kq){const qt=letters(q.text);if(!qt)continue;
        for(let a=0;a<L.length;a++){let acc="",b=a;for(;b<L.length&&acc.length<qt.length+40;b++){acc+=letters(L[b]);if(acc.includes(qt))break}
          if(acc.includes(qt)){/* trim leading lines not part of the quote */let st=a;while(st<b&&letters(L.slice(st+1,b+1).join("")).includes(qt))st++;for(let j=st;j<=b;j++)mark.add(j);break}}}
      const prose=isProse(it),mid="m"+it.id;
      const ref=`<a class="mr" id="r${mid}" epub:type="noteref" href="#${mid}">¶</a>`;
      let txt;
      if(prose){txt=`<p class="pr">${L.map((l,j)=>{const h=inline(l.replace(/^~/,""),glf);return mark.has(j)?`<span class="kq">${h}</span>`:h}).join(" ")} ${ref}</p>`}
      else txt=L.map((l,j)=>{const song=/^~/.test(l),h=inline(l.replace(/^~/,""),glf);
        return `<p class="l${song?" song":""}${mark.has(j)?" kq":""}">${mark.has(j)&&!mark.has(j-1)?'<span class="kqm">❦ </span>':""}${h}${j===L.length-1?" "+ref:""}</p>`}).join("");
      const pt=PARTS[it.id];
      const mod=pt&&pt.length?pt.map(x=>`<p>${esc(x[2])}</p>`).join(""):`<p>${esc(it.m||"")}</p>`;
      crib.push(`<li class="cr" id="${mid}" epub:type="endnote">${mod.replace("<p>",`<p><span class="crw">${esc(title(it.who))}</span> `)}${kq.map(q=>`<p class="crk">❦ Key quote. ${esc(q.note||"")}${EX.why&&EX.why[(P.QUOTES.quotes||[]).indexOf(q)]?" "+esc(EX.why[(P.QUOTES.quotes||[]).indexOf(q)]):""}</p>`).join("")}<p class="back"><a href="#r${mid}">‹ back</a></p></li>`);
      return `<div class="sp" id="s${it.id}"><p class="who">${esc(title(it.who))}</p>${txt}</div>`}).join("\n");
    files.push({name:sf,title:`${meta.title}: ${sName(s)}`,body:`
<section class="scene" epub:type="chapter">
<header class="sh">
<p class="splay">${esc(C.short||meta.title)}</p>
<h2 id="h${s.id}">${esc(sName(s))}</h2>
<p class="loc">${esc(s.loc||"")}</p>
</header>
<aside class="before" epub:type="tip">
<p class="bh">Before you read</p>
${preQ?`<p><b>Read to find out.</b> ${esc(preQ)}</p>`:""}
<p><b>On stage.</b> ${who.map(w=>esc(title(w))).join(", ")}</p>
${EX.place&&EX.place[s.id]?`<p><b>Setting.</b> ${esc(EX.place[s.id])}</p>`:""}
${sofar.length?`<p><b>Story so far.</b></p><ul>${sofar.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:""}
</aside>
<div class="text">
${body}
</div>
<p class="fin">❦</p>
${ss.sum?`<aside class="arg" epub:type="tip"><p class="bh">The Argument</p><p>${esc(ss.sum)}</p>${(ss.key||[]).length?`<ul>${ss.key.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:""}</aside>`:""}
${gList.length?`<section class="words" epub:type="endnotes"><h3>Words in this scene</h3><ol class="wl">${gList.map(([gid,w,m])=>`<li id="${gid}" epub:type="endnote"><p><b>${esc(w)}</b> ${esc(m)} <a class="bk" href="#r${gid}">‹</a></p></li>`).join("")}</ol></section>`:""}
<section class="crib" epub:type="endnotes"><h3>${esc(sName(s))} in modern English</h3><ol>${crib.join("\n")}</ol></section>
</section>`});
  });
  return {files,nav:playNav,speeches:P.DATA.filter(d=>d.t==="sp").length};
}

/* ---------- page frame ---------- */
const page=(t,body)=>`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><meta charset="utf-8"/><title>${esc(t)}</title><link rel="stylesheet" type="text/css" href="folio.css"/></head>
<body>${body}</body></html>`;

const CSS=fs.readFileSync(path.join(HERE,"folio.css"),"utf8");
const FONTS=["CrimsonPro-Regular","CrimsonPro-SemiBold","CrimsonPro-Italic","IMFellEnglish-Regular","IMFellEnglish-Italic","IMFellEnglishSC-Regular"];

function main(){
  const files=[],navTop=[];let total=0,n=0;
  const front=[
   {name:"titlepage.xhtml",title:"Title page",body:`<section class="btitle" epub:type="titlepage">
<h1>Shakespeare</h1><p class="bsub">The Complete Plays</p>
<p class="trule">❦</p>
<p class="bmod">with Modern English</p>
<p class="bmid">The thirty-six plays of the First Folio, 1623:<br/>Comedies, Histories and Tragedies</p></section>`},
   {name:"howto.xhtml",title:"How to read this edition",body:`<section class="howto" epub:type="preface"><h2>How to read this edition</h2>
<p>Each play follows the 1623 First Folio's order: fourteen Comedies, ten Histories and twelve Tragedies. The text is the original; the modern English is one tap away.</p>
<p><b>¶ after a speech.</b> Tap it to see that speech in modern English. Long speeches come in short parts. Tap outside the pop-up, or <i>‹ back</i>, to return.</p>
<p><b>Underlined words.</b> Tap for a short gloss of an old word, given the first time it is used in each scene.</p>
<p class="kq"><span class="kqm">❦ </span>Key quotes are set in bold with a fleuron. The pop-up after the speech says why the line matters.</p>
<p><b>Before you read.</b> Each scene opens with a question to read for, who is on stage, the setting and the story so far. Nothing in it gives away the scene ahead.</p>
<p><b>The Argument.</b> After each scene: what happened, and the points to remember. Then the scene's words and the whole scene in modern English, to read straight through if you prefer.</p>
<p>Use the Kindle's Go To menu for the contents: genre, play, act and scene.</p>
<p class="small">Modern English, summaries and notes are from the Shakespeare Folio app, written fresh from the play texts. Original texts from Project Gutenberg.</p></section>`}];
  if(SOLO){front.shift();front[0].body=front[0].body.replace(/<p>Each play follows[^]*?one tap away\.<\/p>/,"<p>The text is the original; the modern English is one tap away.</p>")}
  files.push(...front);
  files.push({name:"contents.xhtml",title:"Contents",body:null});
  const genres=[];
  for(const [g,ids] of Object.entries(FOLIO)){
    const gf=`g-${g.toLowerCase()}.xhtml`,gn={label:g,href:gf,kids:[]};
    const plays=[];
    for(const id of ids){n++;if(ONLY.length&&!ONLY.includes(id))continue;
      const r=buildPlay(n,id);files.push(...r.files.slice(0,0));plays.push([id,r]);total+=r.speeches;gn.kids.push(r.nav)}
    if(!plays.length)continue;
    if(!SOLO)files.push({name:gf,title:g,body:`<section class="gpage" epub:type="part"><p class="trule">❦</p><h1 id="${g}">${g}</h1><ol class="glist">${plays.map(([id,r])=>`<li><a href="${r.nav.href}">${esc(r.nav.label)}</a></li>`).join("")}</ol></section>`});
    for(const [,r] of plays)files.push(...r.files);
    if(SOLO)navTop.push(...gn.kids);else navTop.push(gn);genres.push(gn)}
  const navList=(xs,d)=>`<ol>${xs.map(x=>`<li><a href="${x.href}">${esc(x.label)}</a>${x.kids&&x.kids.length?navList(x.kids,d+1):""}</li>`).join("")}</ol>`;
  const contents=`<section class="contents" epub:type="toc"><h2>Contents</h2>${genres.map(g=>`<h3><a href="${g.href}">${esc(g.label)}</a></h3><ol class="clist">${g.kids.map(p=>`<li><a href="${p.href}">${esc(p.label)}</a></li>`).join("")}</ol>`).join("")}</section>`;
  const soloC=SOLO?`<section class="contents" epub:type="toc"><h2>Contents</h2>${navTop[0].kids.map(a=>`<h3><a href="${a.href}">${esc(a.label)}</a></h3><ol class="clist">${a.kids.map(x=>`<li><a href="${x.href}">${esc(x.label)}</a></li>`).join("")}</ol>`).join("")}</section>`:null;
  files.find(f=>f.name==="contents.xhtml").body=soloC||contents;
  const navX=`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><meta charset="utf-8"/><title>Contents</title><link rel="stylesheet" type="text/css" href="folio.css"/></head>
<body><nav epub:type="toc" id="toc"><h2>Contents</h2>${navList([{label:"How to read this edition",href:"howto.xhtml"},...navTop],0)}</nav>
<nav epub:type="landmarks" hidden=""><ol><li><a epub:type="cover" href="cover.xhtml">Cover</a></li><li><a epub:type="toc" href="contents.xhtml">Contents</a></li><li><a epub:type="bodymatter" href="${navTop[0].kids[0].href}">Begin reading</a></li></ol></nav></body></html>`;
  const BT=SOLO?navTop[0].label:"";
  /* NCX for older readers */
  let po=0,pn=0;const PO={};const ncxPts=(xs)=>xs.map(x=>{pn++;if(!PO[x.href])PO[x.href]=++po;return `<navPoint id="n${pn}" playOrder="${PO[x.href]}"><navLabel><text>${esc(x.label)}</text></navLabel><content src="${x.href}"/>${x.kids?ncxPts(x.kids):""}</navPoint>`}).join("");
  const uid="urn:uuid:"+(()=>{const h=crypto.createHash("sha1").update("shakespeare-folio-kindle"+(SOLO?"-"+SOLO:"")).digest("hex");return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`})();
  const ncx=`<?xml version="1.0" encoding="utf-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="4"/></head><docTitle><text>${SOLO?esc(BT):"Shakespeare: The Complete Plays"}</text></docTitle><navMap>${ncxPts([{label:"How to read this edition",href:"howto.xhtml"},...navTop])}</navMap></ncx>`;
  /* cover */
  const bookCover=SOLO?[path.join(HERE,"out","covers",SOLO+"-book.jpg"),path.join(HERE,"out","covers",SOLO+".jpg")].find(f=>fs.existsSync(f)):["cover.jpg","cover.png"].map(f=>path.join(HERE,f)).find(f=>fs.existsSync(f))||[path.join(HERE,"out","covers","book.jpg")].find(f=>fs.existsSync(f));
  const media=[];
  if(bookCover){const ext=path.extname(bookCover).slice(1);media.push({id:"cover-image",href:"cover."+ext,type:ext==="png"?"image/png":"image/jpeg",data:fs.readFileSync(bookCover),props:"cover-image"});
    files.unshift({name:"cover.xhtml",title:"Cover",body:`<div class="bcov"><img src="cover.${ext}" alt="Cover"/></div>`,props:null,cover:true})}
  else console.warn("no book cover: add tools/kindle/cover.jpg or run covers.js");
  const usedCovers=new Set();for(const f of files)if(f.body)for(const m of f.body.matchAll(/src="covers\/([^"]+)"/g))usedCovers.add(m[1]);
  for(const c of usedCovers)media.push({id:"c-"+c.replace(/\W/g,"_"),href:"covers/"+c,type:"image/jpeg",data:fs.readFileSync(path.join(HERE,"out","covers",c))});
  for(const f of FONTS)media.push({id:"f-"+f,href:"fonts/"+f+".ttf",type:"font/ttf",data:fs.readFileSync(path.join(HERE,"fonts",f+".ttf"))});
  media.push({id:"css",href:"folio.css",type:"text/css",data:Buffer.from(CSS)});
  const now=new Date().toISOString().replace(/\.\d+Z$/,"Z");
  const opf=`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="en">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">${uid}</dc:identifier>
<dc:title id="t">${SOLO?esc(BT):"Shakespeare: The Complete Plays"}</dc:title>
<meta refines="#t" property="title-type">main</meta>
<dc:title id="st">with Modern English</dc:title>
<meta refines="#st" property="title-type">subtitle</meta>
<dc:creator id="au">William Shakespeare</dc:creator><meta refines="#au" property="role" scheme="marc:relators">aut</meta>
<dc:contributor>Shakespeare Folio</dc:contributor>
<dc:language>en</dc:language>
<dc:subject>Drama</dc:subject>
<dc:description>${SOLO?esc(BT)+", from the 1623 First Folio,":"All thirty-six plays of the 1623 First Folio,"} each speech with a tap-to-reveal modern English version, scene openers, summaries, glossary and key quotes.</dc:description>
<meta property="dcterms:modified">${now}</meta>
${bookCover?'<meta name="cover" content="cover-image"/>':""}
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
${files.map((f,i)=>`<item id="x${i}" href="${f.name}" media-type="application/xhtml+xml"/>`).join("\n")}
${media.map(m=>`<item id="${m.id}" href="${m.href}" media-type="${m.type}"${m.props?` properties="${m.props}"`:""}/>`).join("\n")}
</manifest>
<spine toc="ncx">
${files.map((f,i)=>`<itemref idref="x${i}"${f.cover?' linear="yes"':""}/>`).join("\n")}
</spine>
<guide>${bookCover?'<reference type="cover" title="Cover" href="cover.xhtml"/>':""}<reference type="toc" title="Contents" href="contents.xhtml"/><reference type="text" title="Begin" href="${navTop[0].kids[0].href}"/></guide>
</package>`;
  const entries=[["mimetype",Buffer.from("application/epub+zip"),true],
    ["META-INF/container.xml",Buffer.from(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)],
    ["OEBPS/content.opf",Buffer.from(opf)],["OEBPS/nav.xhtml",Buffer.from(navX)],["OEBPS/toc.ncx",Buffer.from(ncx)],
    ...files.map(f=>["OEBPS/"+f.name,Buffer.from(page(f.title,f.body))]),
    ...media.map(m=>["OEBPS/"+m.href,m.data])];
  fs.mkdirSync(path.dirname(OUT),{recursive:true});
  fs.writeFileSync(OUT,zip(entries));
  console.log(`wrote ${path.relative(process.cwd(),OUT)}: ${genres.reduce((a,g)=>a+g.kids.length,0)} plays, ${total} speeches, ${files.length} pages, ${(fs.statSync(OUT).size/1048576).toFixed(1)} MB`);
}

/* ---------- minimal zip (store mimetype, deflate the rest) ---------- */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=b=>{let c=0xffffffff;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xffffffff)>>>0};
function zip(entries){const chunks=[],cen=[];let off=0;
  for(const [name,data,store] of entries){const nb=Buffer.from(name),crc=crc32(data),comp=store?data:zlib.deflateRawSync(data,{level:9}),meth=store?0:8;
    const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0,6);h.writeUInt16LE(meth,8);h.writeUInt32LE(0,10);
    h.writeUInt32LE(crc,14);h.writeUInt32LE(comp.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(nb.length,26);h.writeUInt16LE(0,28);
    chunks.push(h,nb,comp);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0,8);c.writeUInt16LE(meth,10);c.writeUInt32LE(0,12);
    c.writeUInt32LE(crc,16);c.writeUInt32LE(comp.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(nb.length,28);c.writeUInt32LE(off,42);
    cen.push(c,nb);off+=30+nb.length+comp.length}
  const cb=Buffer.concat(cen),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(cb.length,12);e.writeUInt32LE(off,16);
  return Buffer.concat([...chunks,cb,e])}

main();
