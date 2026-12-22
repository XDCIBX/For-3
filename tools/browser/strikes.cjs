// Лист ударов оружием: node tools/browser/strikes.cjs <файл.png> <класс> "оружие:вариантов,…" [ячейка] [доли времени] [поворот] [угол] [редкость] [умение]
// Строка — вариант удара в серии, столбец — момент; нужен dev-сервер и python3 с Pillow.
const { chromium } = require('playwright');
(async()=>{const [out,cls,list,cell='190',ks='0,0.15,0.25,0.35,0.45,0.55,0.7,0.9',rot='-0.7',el='14',r='rare',sk='0']=process.argv.slice(2);const S=+cell,K=ks.split(',').map(Number);
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const fs=[];for(const it of list.split(',')){const [w,n]=it.split(':');const N=+(n||1);
const p=await b.newPage({viewport:{width:S*K.length,height:S*N}});p.setDefaultTimeout(60000);p.on('pageerror',e=>console.log(w,'PAGEERROR',e.message));
await p.goto(`http://localhost:5173/dev/preview.html?freeze=1&detail=2&cls=${cls}&eq=1&armor=leather&w=${w}&r=${r}`);await p.waitForFunction('window.ready');
await p.evaluate(([S,K,rot,el,N,sk])=>window.__strike(S,K,rot,el,N,sk),[S,K,+rot,+el,N,+sk]);const f=out+'.'+w+'.png';await p.screenshot({path:f});fs.push(f);await p.close();}
await b.close();require('child_process').execFileSync('python3',['-c',`
import sys
from PIL import Image
im=[Image.open(f) for f in sys.argv[2:]]
o=Image.new('RGB',(im[0].width,sum(i.height for i in im)));y=0
for i in im: o.paste(i,(0,y)); y+=i.height
o.save(sys.argv[1])`,out,...fs]);})().catch(e=>{console.log(e.message.slice(0,500));process.exit(1)});
