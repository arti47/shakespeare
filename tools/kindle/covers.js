#!/usr/bin/env node
/* Kindle edition covers (needs Playwright + Chromium; not part of the app build).
   node tools/kindle/covers.js            -> out/covers/<slug>.jpg (each play's Library cloth cover, 1200x1800)
                                             out/covers/book.jpg   (book cover: tools/kindle/cover-art.(png|jpg) + type, 1600x2560)
   Serves the repo on a local port so covers.js and the shelf CSS render exactly as in the app. */
"use strict";
const fs=require("fs"),path=require("path"),http=require("http");
const ROOT=path.resolve(__dirname,"../.."),HERE=__dirname,OUT=path.join(HERE,"out","covers");
let chromium;try{({chromium}=require("playwright"))}catch(e){console.error("covers.js needs Playwright");process.exit(1)}
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".woff2":"font/woff2",".ttf":"font/ttf",".png":"image/png",".jpg":"image/jpeg",".json":"application/json",".webmanifest":"application/json"};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split("?")[0]);let f=path.join(ROOT,u);if(!f.startsWith(ROOT))return r.end();
  if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,"index.html");
  if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader("Content-Type",MIME[path.extname(f)]||"application/octet-stream");fs.createReadStream(f).pipe(r)});

/* book cover type styles */
const STYLE="b";
const STYLES={
 a:{w:1360,css:`.t{top:170px}.au{font:600 250px/1 CSC;letter-spacing:.12em;margin-right:-.12em}.rule{width:820px;margin:44px auto 34px}.sub{font:italic 500 128px/1 CGI}
  .me{font:600 66px/1 CSC;letter-spacing:.28em;margin-right:-.28em}.n{font:italic 500 54px/1 CGI;margin-top:28px}`},
 b:{w:1380,pre:"William",css:`.t{top:130px}.pre{font:italic 500 120px/1 CGI;margin-bottom:6px}.au{font:400 270px/1 FSC;letter-spacing:.06em;margin-right:-.06em}.rule{width:700px;margin:36px auto 30px}.sub{font:italic 400 118px/1 FI}
  .me{font:400 70px/1 FSC;letter-spacing:.2em;margin-right:-.2em}.n{font:italic 400 54px/1 FI;margin-top:26px}`},
 c:{w:1300,frame:false,css:`.t{top:200px}.au{font:600 210px/1 CGB;letter-spacing:.2em;margin-right:-.2em}.rule{width:560px;margin:56px auto 46px}.sub{font:600 74px/1 CSC;letter-spacing:.34em;margin-right:-.34em}
  .f{bottom:190px}.me{font:italic 500 92px/1 CGI}.n{font:600 40px/1 CSC;letter-spacing:.3em;margin-top:30px;text-transform:uppercase}`}};

(async()=>{
  await new Promise(ok=>srv.listen(0,ok));const base=`http://127.0.0.1:${srv.address().port}`;
  fs.mkdirSync(OUT,{recursive:true});
  const br=await chromium.launch();
  /* 1. play covers, rendered by the shelf's own coverHTML() inside a detail-sheet style cover */
  {const pg=await br.newPage({viewport:{width:800,height:1000},deviceScaleFactor:2});
    await pg.addInitScript(()=>{try{localStorage.setItem("folio-welcome","1");localStorage.setItem("folio-mode","full");localStorage.setItem("folio-theme","light")}catch(e){}});
    await pg.goto(base+"/index.html");await pg.waitForFunction(()=>window.coverHTML&&window.PLAYS!==undefined||typeof PLAYS!=="undefined");
    await pg.evaluate(()=>document.fonts.ready);
    const ids=await pg.evaluate(()=>PLAYS.map(p=>p.id));
    for(const id of ids){
      await pg.evaluate(id=>{const p=PLAYS.find(x=>x.id===id);let h=document.getElementById("kcov");if(!h){h=document.createElement("div");h.id="kcov";document.body.appendChild(h)}
        h.setAttribute("style","position:fixed;left:0;top:0;width:600px;height:900px;z-index:99999;background:#000;display:block");
        h.innerHTML=`<div class="dtop" style="display:block;margin:0;padding:0"><span class="cover" style="--c:${p.c||""};width:600px;height:900px;display:block;max-width:none;border-radius:0;box-shadow:none;transform:none" aria-hidden="true">${coverHTML(p,null)}</span></div>`},id);
      await pg.waitForTimeout(60);
      await pg.locator("#kcov .cover").screenshot({path:path.join(OUT,id+".jpg"),type:"jpeg",quality:90})}
    console.log("play covers:",ids.length);await pg.close()}
  /* 2. book cover: the art plus type set here (STYLE picks a layout; --styles a,b,c renders book-<k>.jpg for each) */
  const jobs=[];
  const art0=["cover-art.png","cover-art.jpg","cover-art.jpeg"].map(f=>path.join(HERE,f)).find(f=>fs.existsSync(f));
  if(art0)jobs.push({art:art0,au:"SHAKESPEARE",sub:"The Complete Plays",n:"All thirty-six plays of the First Folio",out:"book"});
  /* single-play books: art/<slug>.jpg -> out/covers/<slug>-book.jpg */
  const plain=t=>String(t||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
  for(const f of fs.existsSync(path.join(HERE,"art"))?fs.readdirSync(path.join(HERE,"art")):[]){const id=f.replace(/\.(jpe?g|png)$/,"");if(id===f||!fs.existsSync(path.join(ROOT,id,"play.js")))continue;
    const C=new Function(fs.readFileSync(path.join(ROOT,id,"play.js"),"utf8")+";return CFG")();
    jobs.push({art:path.join(HERE,"art",f),pre:plain(C.pre)||"William",au:plain(C.h1||C.title).toUpperCase(),sub:"William Shakespeare",n:"From the First Folio of 1623",out:id+"-book",solo:1})}
  for(const J of jobs){const art=J.art;const pg=await br.newPage({viewport:{width:1600,height:2560},deviceScaleFactor:1});
    const b64=fs.readFileSync(art).toString("base64"),ext=path.extname(art).slice(1).replace("jpg","jpeg");
    const font=f=>"data:font/ttf;base64,"+fs.readFileSync(path.join(HERE,"cover-fonts",f)).toString("base64");
    const ff=f=>"data:font/ttf;base64,"+fs.readFileSync(path.join(HERE,"fonts",f)).toString("base64");
    const wanted=(process.argv.includes("--styles")?process.argv[process.argv.indexOf("--styles")+1]:"").split(",").filter(Boolean);
    const list=wanted.length?wanted:[STYLE];
    for(const k of list){const st=STYLES[k];const pre=J.solo?J.pre:st.pre;if(!st)throw new Error("no cover style "+k);
      await pg.setContent(`<!doctype html><html><head><style>
@font-face{font-family:CSC;src:url(${font("CormorantSC-SemiBold.ttf")})}
@font-face{font-family:CGI;font-style:italic;src:url(${font("CormorantGaramond-Italic.ttf")})}
@font-face{font-family:CGB;src:url(${font("CormorantGaramond-SemiBold.ttf")})}
@font-face{font-family:FSC;src:url(${ff("IMFellEnglishSC-Regular.ttf")})}
@font-face{font-family:FI;font-style:italic;src:url(${ff("IMFellEnglish-Italic.ttf")})}
html,body{margin:0;width:1600px;height:2560px;overflow:hidden;background:#0b1426}
.art{position:absolute;inset:0;background:url(data:image/${ext};base64,${b64}) center/cover no-repeat}
.top{position:absolute;left:0;right:0;top:0;height:1000px;background:linear-gradient(#08101fd0 0,#08101f90 45%,#08101f00 100%)}
.bot{position:absolute;left:0;right:0;bottom:0;height:560px;background:linear-gradient(#0000 0,#050a14c0 45%,#050a14f2 100%)}
.gold{background:linear-gradient(180deg,#fff3c4 0%,#f1cf78 28%,#c9973a 55%,#f6dc8f 72%,#a87628 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 3px 2px #0009)}
.t{position:absolute;left:0;right:0;text-align:center}
.au{display:inline-block;white-space:nowrap}
.rule{display:flex;align-items:center;justify-content:center;gap:34px;margin:0 auto}
.rule i{flex:1;height:3px;background:linear-gradient(90deg,#0000,#e3bc63,#0000)}
.rule b{font:400 60px/1 CGB;color:#e9c66e}
.sub,.pre{color:#f4ead2;text-shadow:0 3px 14px #000c}
.f{position:absolute;left:0;right:0;bottom:150px;text-align:center}
.me{color:#f4ead2;text-shadow:0 2px 10px #000;white-space:nowrap}
.n{color:#d9c79e;text-shadow:0 2px 10px #000}
.fr{position:absolute;inset:44px;border:2px solid #e3bc6388;outline:1px solid #e3bc6355;outline-offset:-14px}
${st.css}
</style></head><body><div class="art"></div><div class="top"></div><div class="bot"></div>${st.frame===false?"":'<div class="fr"></div>'}
<div class="t">${pre?`<div class="pre">${pre}</div>`:""}<div class="au gold">${J.au}</div><div class="rule"><i></i><b>❦</b><i></i></div><div class="sub">${J.sub}</div></div>
<div class="f"><div class="me">${st.me||"WITH MODERN ENGLISH"}</div><div class="n">${J.n}</div></div></body></html>`);
      await pg.evaluate(async w=>{await document.fonts.ready;const a=document.querySelector('.au');let z=parseFloat(getComputedStyle(a).fontSize);while(a.getBoundingClientRect().width>w&&z>80){z-=2;a.style.fontSize=z+'px'}},st.w||1340);
      const f=list.length>1||wanted.length?`${J.out}-${k}.jpg`:`${J.out}.jpg`;
      await pg.screenshot({path:path.join(OUT,f),type:"jpeg",quality:92});console.log("book cover",f)}
    await pg.close()}
  if(!jobs.length)console.warn("no tools/kindle/cover-art.(png|jpg) or art/<slug>.jpg: book covers skipped");
  await br.close();srv.close();
})().catch(e=>{console.error(e);process.exit(1)});
