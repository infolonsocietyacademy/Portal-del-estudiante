/* OLFX Login: local illustrative candlesticks. No network, no authentication changes. */
(()=>{"use strict";
 const canvas=document.getElementById("olfxLiveCandles"),btn=document.getElementById("olfxCandlePause"),count=document.getElementById("olfxCandleCountdown"),auth=document.getElementById("auth");
 if(!canvas||!btn||!count||!auth)return;
 const box=canvas.closest(".olfxNeonVisual");
 let ctx;try{ctx=canvas.getContext("2d")}catch{return}if(!ctx)return;
 const reduce=matchMedia("(prefers-reduced-motion: reduce)"),duration=3000,interval=110;
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 let paused=reduce.matches,intersecting=true,candles=[],last=100,velocity=0,age=0,elapsed=0,prior=0,raf=0,price=100,target=100,shift=0,shown=0,plotW=0,plotH=0;
 function tickPrice(v){const pull=(100-v)*.012;velocity=clamp(velocity*.66+(Math.random()-.5)*1.35+pull,-1.7,1.7);return clamp(v+velocity,88,112)}
 for(let i=0;i<27;i++){let o=last,h=o,l=o;for(let k=0;k<12;k++){last=tickPrice(last);h=Math.max(h,last);l=Math.min(l,last)}candles.push({o,h,l,c:last})}
 price=target=last;candles.push({o:price,h:price,l:price,c:price});
 const visible=()=>!document.hidden&&!auth.hidden&&!auth.classList.contains("hidden")&&!document.body.classList.contains("olonMaintenancePending")&&!document.body.classList.contains("olonMaintenanceBlocked")&&intersecting&&box.getClientRects().length>0;
 function resize(){const r=canvas.getBoundingClientRect();if(r.width<2||r.height<2)return;const dpr=Math.min(window.devicePixelRatio||1,2.5);plotW=r.width;plotH=r.height;const w=Math.round(plotW*dpr),h=Math.round(plotH*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}ctx.setTransform(dpr,0,0,dpr,0,0);draw()}
 function draw(){const W=plotW,H=plotH;if(W<2||H<2)return;ctx.clearRect(0,0,W,H);const right=W-12,top=15,bottom=H-16,n=W<450?17:24,step=right/(n+.5),list=candles.slice(-n);const low=Math.min(...list.map(c=>c.l))-1.1,high=Math.max(...list.map(c=>c.h))+1.1,y=v=>top+(high-v)/(high-low)*(bottom-top);ctx.lineWidth=1;ctx.strokeStyle="#21445c55";for(let j=1;j<5;j++){const a=top+(bottom-top)*j/5;ctx.beginPath();ctx.moveTo(0,a);ctx.lineTo(W,a);ctx.stroke()}for(let j=1;j<9;j++){ctx.beginPath();ctx.moveTo(W*j/9,0);ctx.lineTo(W*j/9,H);ctx.stroke()}
 const live=list[list.length-1],color=live.c>=live.o?"#32e2a1":"#ff6b83";ctx.strokeStyle=color+"88";ctx.setLineDash([3,5]);ctx.beginPath();ctx.moveTo(0,y(price));ctx.lineTo(W,y(price));ctx.stroke();ctx.setLineDash([]);
 list.forEach((c,i)=>{const x=right-(list.length-1-i)*step-step*.6+shift,fill=c.c>=c.o?"#32e2a1":"#ff6b83",bw=Math.max(3,step*.52);ctx.strokeStyle=fill;ctx.lineWidth=i===list.length-1?1.6:1;ctx.beginPath();ctx.moveTo(x,y(c.h));ctx.lineTo(x,y(c.l));ctx.stroke();ctx.fillStyle=fill;ctx.globalAlpha=i===list.length-1?1:.85;ctx.fillRect(x-bw/2,Math.min(y(c.o),y(c.c)),bw,Math.max(1.6,Math.abs(y(c.o)-y(c.c))));ctx.globalAlpha=1});
 ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=6;ctx.beginPath();ctx.arc(Math.min(W-3,right-step*.6+shift),y(price),2.5,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
 }
 function frame(t){raf=0;if(paused||!visible()){prior=0;return}const dt=prior?Math.min(t-prior,80):0;prior=t;elapsed+=dt;age+=dt;shift*=Math.exp(-dt/135);while(elapsed>=interval){elapsed-=interval;target=tickPrice(target)}
 price+=(target-price)*(1-Math.exp(-dt/95));const c=candles[candles.length-1];c.c=price;c.h=Math.max(c.h,price);c.l=Math.min(c.l,price);
 if(age>=duration){age-=duration;candles.push({o:price,h:price,l:price,c:price});if(candles.length>28)candles.shift();shift=(plotW-12)/((plotW<450?17:24)+.5)}
 const seconds=Math.max(1,Math.ceil((duration-age)/1000));if(shown!==seconds){shown=seconds;count.textContent="NUEVA VELA · "+seconds+"s"}draw();raf=requestAnimationFrame(frame);
 }
 function sync(){if(paused||!visible()){cancelAnimationFrame(raf);raf=0;prior=0;return}if(!raf){resize();prior=0;raf=requestAnimationFrame(frame)}}
 function setPaused(p){paused=p;box.dataset.paused=String(p);btn.setAttribute("aria-pressed",String(p));btn.setAttribute("aria-label",p?"Reanudar animación de velas":"Pausar animación de velas");btn.textContent=p?"▶":"Ⅱ";shown=0;count.textContent=p?"ANIMACIÓN PAUSADA":"NUEVA VELA · 3s";sync()}
 canvas.hidden=false;btn.hidden=false;count.hidden=false;box.dataset.chartReady="true";
 btn.addEventListener("click",()=>setPaused(!paused));document.addEventListener("visibilitychange",sync);
 if(reduce.addEventListener)reduce.addEventListener("change",e=>setPaused(e.matches));
 if(window.ResizeObserver)new ResizeObserver(()=>{resize();sync()}).observe(canvas);else window.addEventListener("resize",()=>{resize();sync()});
 if(window.IntersectionObserver)new IntersectionObserver(entries=>{intersecting=entries[0].isIntersecting;sync()}).observe(box);
 const observer=new MutationObserver(sync);observer.observe(auth,{attributes:true,attributeFilter:["class","hidden","style"]});observer.observe(document.body,{attributes:true,attributeFilter:["class"]});
 resize();setPaused(paused);
})();