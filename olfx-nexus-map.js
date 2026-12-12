/* OLFX Nexus – local illustration of existing monitor states.
   Animation time has no relationship to request time or trade execution. */
(() => {
"use strict";
const TAU=2*Math.PI;
const colors={ok:"#2bdcff",live:"#51f8fc",warn:"#ffbd53",error:"#ff647d",unknown:"#577a91"};
const active=s=>s==="ok"||s==="live";
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function layout(narrow){
  if(narrow)return {w:510,h:672,center:[255,336],scale:.84,
    units:[[85,152],[255,152],[425,152],[85,530],[255,530],[425,530]],
    routes:[
      [[85,182],[85,218],[136,269],[163,269],[193,299]],
      [[255,182],[255,260]],
      [[425,182],[425,218],[374,269],[347,269],[317,299]],
      [[85,460],[85,437],[137,385],[182,385]],
      [[255,460],[255,416]],
      [[425,460],[425,437],[373,385],[328,385]]
    ]};
  return {w:1000,h:550,center:[500,268],scale:1,
    units:[[160,99],[111,263],[166,448],[840,99],[889,263],[834,448]],
    routes:[
      [[220,99],[298,99],[390,191],[415,191],[438,214]],
      [[171,263],[249,263],[274,247],[318,247],[343,272],[372,272]],
      [[225,445],[294,445],[395,344],[425,344],[444,325]],
      [[780,99],[702,99],[610,191],[585,191],[562,214]],
      [[829,263],[751,263],[726,247],[682,247],[657,272],[628,272]],
      [[775,445],[706,445],[605,344],[575,344],[556,325]]
    ]};
}
function track(points){
  const lengths=[0];
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i],p=points[i-1];
    lengths.push(lengths[i-1]+Math.hypot(x-p[0],y-p[1]));
  }
  const size=lengths[lengths.length-1];
  const at=d=>{
    d=clamp(d,0,size);
    let j=1;
    while(lengths[j]<d)j++;
    const p=points[j-1],q=points[j],f=(d-lengths[j-1])/(lengths[j]-lengths[j-1]);
    return [p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f];
  };
  return {points,size,at};
}
function scene(canvas,compact,states,makeCanvas){
  const geo=layout(compact),{w,h,units,center:[cx,cy],scale}=geo;
  const lanes=geo.routes.map(track),lights=[];
  const base=makeCanvas(canvas.width,canvas.height),out=canvas.getContext("2d");
  let c=base.getContext("2d");
  const matrix=[canvas.width/w,0,0,canvas.height/h,0,0];
  function setup(){c.setTransform(...matrix);c.lineCap="round";c.lineJoin="round"}
  setup();
  const stops=(g,colors)=>{colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g};
  const grad=(x,y,X,Y,...cols)=>stops(c.createLinearGradient(x,y,X,Y),cols);
  const path=pts=>{c.beginPath();c.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)c.lineTo(...pts[i])};
  const stroke=(color,width=1)=>{c.lineWidth=width;c.strokeStyle=color;c.stroke()};
  const wire=(pts,color,width)=>{path(pts);stroke(color,width)};
  function poly(p,fill,edge,width=1){
    path(p);c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(edge)stroke(edge,width);
  }
  function rect(x,y,W,H,color){c.fillStyle=color;c.fillRect(x,y,W,H)}
  function oval(x,y,a,b,fill,edge,width=1){
    c.beginPath();c.ellipse(x,y,a,b,0,0,TAU);
    if(fill){c.fillStyle=fill;c.fill()}if(edge)stroke(edge,width);
  }
  function glow(x,y,r,color,strength=1,aspect=1){
    c.save();c.translate(x,y);c.scale(1,aspect);c.globalAlpha*=strength;
    const g=c.createRadialGradient(0,0,0,0,0,r);
    g.addColorStop(0,color);g.addColorStop(.28,color+"77");g.addColorStop(1,color+"00");
    rect(-r,-r,2*r,2*r,g);c.restore();
  }
  function block(x,y,W,D,H,top="#294964",front="#0c1f33",side="#071526",edge="#467798"){
    const z=D*.56;
    poly([[x,y],[x+D,y-z],[x+D+W,y-z],[x+W,y]],top,edge,.9);
    poly([[x+W,y],[x+D+W,y-z],[x+D+W,y-z+H],[x+W,y+H]],side,edge,.85);
    poly([[x,y],[x+W,y],[x+W,y+H],[x,y+H]],front,edge,.85);
  }
  function rack(x,y,k,n,lit=true,cabinet=true){
    c.save();c.translate(x,y);c.scale(k,k);
    const top=-11*n-9;
    block(-26,top,38,16,-top,grad(-26,top-10,24,top,"#5c86a9","#1c3755","#5483a0"),"#0d263d","#071425","#557494");
    for(let j=0;j<5;j++)wire([[15+j*2.5,top+3-j*1.4],[15+j*2.5,-5-j*1.4]],"#163251",1.4);
    for(let j=0;j<n;j++){
      const Y=top+4+j*11;
      rect(-23,Y,32,9,"#030b14");rect(-22,Y,30,1,"#3e647e");
      rect(-21,Y+3,19,4,grad(-21,Y,-2,Y,"#295273","#102441"));
      for(let m=0;m<6;m++)rect(-20+m*3,Y+3,1,4,"#04101e");
      rect(1,Y+3,3,3,j%3?"#4cf0fe":"#38ffb3");
      rect(6,Y+3,1,3,"#f5ad5b");
      if(lit)glow(2,Y+4,6,"#2fe0ff",.44);
    }
    if(cabinet){rect(-26,top,1.4,-top,"#49bfff");rect(11,top,1.4,-top,"#3e91b4")}
    c.restore();
  }
  // Fixed isometric floor and peripheral server aisles are rendered once per layout.
  rect(0,0,w,h,grad(0,0,0,h,"#030c19","#071a2c","#041220","#030a13"));
  glow(cx,cy,compact?308:494,"#0e6ab3",.37,.75);
  for(let i=-36;i<=36;i++){
    const y=cy+i*24;
    for(const sign of [-1,1])wire([[0,y-sign*cx*.52],[w,y+sign*cx*.52]],i%4===0?"#2956785c":"#193f5c75",.85);
    for(let j=-12;j<=12;j+=2){
      const px=cx+(j+(i%2))*24/.52;
      if(px>0&&px<w)rect(px-1,y-1,2,2,"#458fb46e");
    }
  }
  function aisle(x,y,dir){
    c.save();c.translate(x,y);c.scale(dir,1);
    for(let j=0;j<5;j++){
      const xx=j*38, yy=j*19;
      block(xx-26,yy-8,38,22,10,"#112840","#10233a","#06121e","#184a66");
      rack(xx,yy-7,.9,9,false);
    }
    c.restore();
  }
  if(!compact){
    c.save();c.globalAlpha=.5;
    aisle(306,12,1);aisle(w-306,12,-1);
    aisle(295,h+22,1);aisle(w-295,h+22,-1);
    c.restore();
    rect(0,0,w,98,grad(0,0,0,98,"#030c19a0","#030c1900"));
    rect(0,h-114,w,114,grad(0,h-114,0,h,"#040d1900","#020710b8"));
    for(let j=0;j<5;j++){
      const x=306+j*38,y=12+j*19;
      for(const X of [x,w-x])lights.push([X,y-18-(j%3)*10,j*.72,"#32cdfc"]);
    }
  }
  let seed=129;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let j=0;j<100;j++){
    const x=rand()*w,y=rand()*h,d=rand()*32+7,u=rand()>.5?1:-1;
    wire([[x,y],[x+d,y],[x+d+12,y+12*u]],"#214f6e58",.8);
    oval(x,y,1.35,1.35,"#3782ab66");
  }
  const facets=(x,y,W,H,t=6)=>[[x-W+t,y-t*.53],[x-t,y-H+t*.53],[x+t,y-H+t*.53],[x+W-t,y-t*.53],[x+W-t,y+t*.53],[x+t,y+H-t*.53],[x-t,y+H-t*.53],[x-W+t,y+t*.53]];
  function wafer(x,y,W,H,Z,a,b,edge){
    const p=facets(x,y,W,H);
    poly([...p.slice(3),...p.slice(3).reverse().map(([X,Y])=>[X,Y+Z])],b,edge,1.1);
    poly(p,a,edge,1.3);
  }
  function moduleBase(x,y,tone){
    glow(x,y+10,100,tone,.27,.48);
    for(let i=0;i<2;i++){
      const Y=y+4-i*7;
      wafer(x,Y,74,36,6,grad(x-66,Y,x+60,Y,"#123656","#07192f","#1a4567"),"#051325",i?tone:"#254568");
    }
    poly(facets(x,y-3,63,30),"#071324","#35718a",1.2);
    wire([[x-39,y+20],[x-5,y+36],[x+5,y+36],[x+39,y+20]],tone,1.8);
  }
  // Paired luminous traces enter the processor. Short dots are separate from the head.
  lanes.forEach(({points,size,at},i)=>{
    const col=colors[states[i]]||colors.unknown;
    if(!active(states[i])){
      // Leave a visible gap. No lit contact on the processor side.
      c.save();
      wire(points,"#020810",14);
      c.setLineDash([6,8]);wire(points,col+"82",2.5);c.restore();
      const [x,y]=at(size*.52);
      oval(x,y,19,19,"#051324");oval(x,y,13,13,"#061424",col,2);
      if(states[i]==="error"){
        wire([[x-5,y-5],[x+5,y+5]],col,3);
        wire([[x+5,y-5],[x-5,y+5]],col,3);
      }else wire([[x-5,y],[x+5,y]],col,3);
      return;
    }
    wire(points,"#020810",22);wire(points,col+"40",16);wire(points,"#041c32",12);
    wire(points,"#0b526e",5);wire(points,"#1681a5",1.4);
    for(const delta of [-1,1]){
      c.save();
      c.translate(compact?delta*8:0,compact?0:delta*8);
      wire(points,col+"95",1.15);c.restore();
    }
    for(let j=0;j<size;j+=16){const p=at(j);oval(...p,1.5,1.5,col+"88")}
    for(const p of points.slice(1,-1)){oval(...p,5,5,"#09192b",col,1);oval(...p,2,2,col)}
  });
  function database(){
    for(let i=0;i<3;i++){
      const Y=-17-i*21;
      rect(-37,Y,74,15,grad(-37,0,37,0,"#185883","#55bbdc","#124471","#082344","#33678e"));
      c.beginPath();c.ellipse(0,Y+15,37,12,0,0,Math.PI);c.lineTo(-37,Y);c.lineTo(37,Y);c.closePath();
      c.fillStyle=grad(-37,0,37,0,"#1b517c","#56b6d9","#176997","#0f3458","#163856","#326088");c.fill();
      c.beginPath();c.ellipse(0,Y+15,37,12,0,0,Math.PI);stroke("#0b182e",5);
      c.beginPath();c.ellipse(0,Y+14,37,12,0,0,Math.PI);stroke("#54f5ff",2.8);
      oval(0,Y,37,12,grad(-20,Y-8,24,Y+6,"#6ad9ff","#105996","#28678e"),"#91edff",1.5);
      for(let j=0;j<3;j++)oval(12+j*6,Y+17-j*1.1,1.5,1.5,"#bbfffa");
    }
    oval(0,-59,30,8,"#164e79","#83e6ff",1.2);oval(0,-59,15,4,"#1ca4dc","#8fe9fd",.9);
    glow(-9,-61,46,"#56efff",.65,.29);
  }
  function monitor(trader){
    block(-20,3,32,10,4,"#6499ab","#1d3955","#142542");
    block(-6,-14,10,5,18,"#66a0bf","#315974","#142542");
    c.save();c.transform(1,.12,0,1,0,0);
    block(-44,-63,84,5,54,"#85aec9","#132e4b","#244267","#6eb3ce");
    rect(-40,-59,76,44,grad(0,-59,0,-16,"#071e38","#051124"));rect(-39,-58,74,4,"#155376");
    for(let i=0;i<3;i++)rect(-37+i*4,-57,2,2,"#45e5ff");
    if(trader){
      for(let i=0;i<4;i++)rect(-37,-48+i*9,70,.6,"#31658b");
      for(let i=0;i<13;i++){
        const y=-27+Math.sin(i*1.2)*4-i*1.4,t=i%3===1?"#ff9a77":"#39ffcf";
        rect(-34+i*5,y-5,1,14,t);rect(-35.4+i*5,y-2,3.8,7,t);
      }
      wire([[-35,-21],[-14,-33],[1,-28],[25,-46]],"#abeaff",1.1);
    }else{
      rect(-36,-51,15,32,"#133f64");
      for(let i=0;i<4;i++)rect(-34,-47+i*6,10,2,"#48b7ce");
      for(let i=0;i<3;i++)rect(-17+i*17,-50,14,8,i===0?"#1acebf":"#2479bf");
      for(let i=0;i<9;i++){const v=[6,10,7,12,16,9,13,20,18][i];rect(-17+i*5.7,-19-v,4,v,"#4ddffe")}
    }
    c.restore();
    poly([[-32,13],[17,15],[29,9],[-20,7]],"#1b4860","#75bad5",.85);
  }
  function network(){
    for(let j=0;j<3;j++){
      const y=-37+j*15;
      block(-45,y,77,14,12,"#295779",grad(-45,0,31,0,"#568ba8","#18426c","#09243c"),"#0d2135","#5a9fbd");
      for(let k=0;k<8;k++){rect(-42+k*7,y+3,5,5,"#010b13");rect(-42+k*7,y+8,4,1.6,k%2?"#37fed3":"#50caff")}
      rect(17,y+5,10,3,"#76ffed");
    }
    for(const x of [-33,30]){wire([[x,-44],[x,-63]],"#69d9f2",2);oval(x,-64,2,2,"#80f8ff")}
    for(let j=1;j<4;j++){c.beginPath();c.arc(-1,-48,8*j,3.93,5.5);stroke("#3ce7ff",2.4)}
  }
  units.forEach(([x,y],i)=>{
    const color=colors[states[i]]||colors.unknown;
    c.save();c.translate(x,y);moduleBase(0,0,color);
    if(i===0||i===5)monitor(i===0);
    if(i===1)network();
    if(i===2||i===4){rack(-19,-6,.84,6);rack(17,3,.83,6)}
    if(i===3)database();
    c.restore();
    const pins=[[-2,-8],[22,-16],[-17,-38],[18,-44],[20,-22],[0,-8]];
    if(active(states[i]))lights.push([x+pins[i][0],y+pins[i][1],i*.9,color]);
  });
  // Chamfered package, contacts, silicon layers and light pipes.
  c.save();c.translate(cx,cy);c.scale(scale,scale);
  glow(0,0,201,"#049dff",.51,.72);
  for(let j=0;j<3;j++){
    const y=18-j*18;
    wafer(0,y,133,71,14,grad(-127,0,127,0,"#145481","#0a2d51","#105282"),grad(-126,0,126,0,"#185784","#041227","#143e69","#041a34","#0c4572"),"#5cc9fb");
    const rail=facets(0,y+11,133,71).slice(3);
    wire(rail,"#00acff77",6);wire(rail,"#7df9ff",2);
    for(const side of [-1,1])for(let m=0;m<14;m++){
      const x=side*(11+8*m),Y=y+71-Math.abs(x)*.534;
      wire([[x,Y+2],[x,Y+7]],m%4?"#357d9b":"#d4feff",2);
    }
  }
  for(const d of [-1,1])for(const sign of [-1,1])for(let k=0;k<13;k++){
    const x=sign*(12+8*k),y=-18+d*(65-Math.abs(x)*.53);
    wire([[x,y],[x+sign*8,y+6*d]],"#7cdffe",1.7);
  }
  wafer(0,-30,110,59,10,grad(-70,-85,66,21,"#2d93c2","#032343","#0e527c"),"#155882","#78fcff");
  poly(facets(0,-30,97,51),"#061a32","#15c4ec",1.8);
  poly(facets(0,-30,92,48),grad(0,-77,0,15,"#063961","#071b38","#0e5080"),"#559bc4",1);
  for(let k=0;k<8;k++)for(let j=0;j<8;j++)rect((k-j)*10,(k+j)*5.2-67,1.3,1.3,"#45bbd780");
  c.save();c.transform(1,.47,-.89,.55,0,-30);c.font="800 31px Arial, sans-serif";
  c.textAlign="center";c.textBaseline="middle";c.fillStyle="#f2ffff";c.shadowColor="#00ccff";c.shadowBlur=12;c.fillText("OLFX",0,1);c.restore();c.restore();
  lanes.forEach(({points},i)=>{
    const color=colors[states[i]]||colors.unknown;
    if(!active(states[i])){
      oval(...points[0],5,5,"#051324",color,2);
      oval(...points[points.length-1],5,5,"#04111c","#385068",1.5);
      return;
    }
    for(const p of [points[0],points[points.length-1]]){
      glow(...p,17,color,.86);
      oval(...p,6.2,6.2,"#05223e",color,1.9);oval(...p,2.8,2.8,"#e0ffff");
    }
  });
  c=out;
  // The cyan current means the link is confirmed, independent of the poll rate.
  // Only a separate receipt may light up the processor.
  function current(lane,seconds,i,calm){
    const length=lane.size,tail=Math.min(74,length*.32);
    const period=calm?3.4:1.38+(i%3)*.12;
    const streams=calm||length<130?1:2;
    for(let j=0;j<streams;j++){
      const phase=(seconds/period+i*.217+j/streams)%1;
      const d=phase*(length+tail);
      const start=Math.max(0,d-tail),end=Math.min(length,d);
      if(end-start<.1)continue;
      const trail=[];
      for(let s=start;s<end;s+=3)trail.push(lane.at(s));
      const head=lane.at(end);trail.push(head);
      const alpha=clamp((length+tail-d)/tail,0,1);
      c.globalAlpha=alpha*(calm ? .73 : 1);
      const beam=grad(...trail[0],...head,"#007cff00","#00aaff88","#0deaff","#e8ffff");
      wire(trail,beam,8);
      wire(trail.slice(-6),"#b9ffff",3.2);
      glow(...head,23,"#00dcff",.85);
      oval(...head,5.3,5.3,"#f3ffff","#00dfff",1.4);
      if(d>length&& !calm)oval(...head,9,9,null,"#8fffff",1.8);
    }
    c.globalAlpha=1;
  }
  function pulse(lane,tone,d,k,phase){
    const start=Math.max(0,d-78),end=Math.min(lane.size,d);
    if(start>=end)return;
    const points=[];
    for(let s=start;s<end;s+=4)points.push(lane.at(s));
    const head=lane.at(end);points.push(head);
    const tail=points[0],g=grad(...tail,...head,tone+"00",tone+"71",tone,"#e8ffff");
    c.globalAlpha=k;
    wire(points,tone+"40",13);wire(points,g,5);wire(points.slice(-7),g,2.8);
    for(let j=1;j<points.length-1;j++){
      const delta=2.6*Math.sin(j*7.71+phase)*Math.sin(j*1.37+phase*.27);
      points[j][0]+=delta;points[j][1]-=delta;
    }
    wire(points,"#ddffffae",1.2);
    glow(...head,23,tone,.9);glow(...head,10,"#bbffff",.95);
    oval(...head,4.7,4.7,"#f9ffff");
    if(d>lane.size){
      const r=(d-lane.size)/78;
      c.globalAlpha=k*(1-r);oval(...head,7+r*19,7+r*19,null,tone,2);
    }
    c.globalAlpha=1;
  }
  return function draw(seconds,deliveries,calm=false){
    c.setTransform(1,0,0,1,0,0);c.drawImage(base,0,0);
    setup();
    if(!deliveries)return;
    c.save();c.globalCompositeOperation="lighter";
    let arrival=0;
    lanes.forEach((lane,i)=>{
      if(!active(states[i]))return;
      const queue=deliveries[i];
      const duration=1.08+i*.045;
      current(lane,seconds,i,calm);
      while(queue.length&&seconds-queue[0]>duration)queue.shift();
      for(const start of queue){
        const distance=(seconds-start)/duration*(lane.size+78);
        pulse(lane,"#46ffb8",distance,1,seconds*42+i*7);
        if(distance>=lane.size)arrival=Math.max(arrival,1-(distance-lane.size)/78);
      }
    });
    if(states.some(active)){
      if(arrival>0&&!calm){
        glow(cx,cy+26*scale,92,"#34ffce",arrival*.8,.52);
        c.globalAlpha=arrival;
        poly(facets(cx,cy-30*scale,110*scale,59*scale),null,"#98ffe2",3.2);
        c.globalAlpha=1;
      }
      if(calm){c.restore();return}
      for(const [x,y,offset,color] of lights){
        const a=.5+Math.sin(seconds*5.2+offset)*.48;
        glow(x,y,8,color,a);oval(x,y,1.8,1.5,color);
      }
      if(active(states[3])){
        const [x,y]=units[3],z=(seconds*.82)%1;
        c.beginPath();c.ellipse(x,y-64+z*63,37,12,0,0,Math.PI);
        c.globalAlpha=Math.sin(Math.PI*z)*.8;stroke("#95fcff",2.8);
      }
    }
    c.restore();
  };
}
// Use the browser frame clock while visible. A local timer keeps the diagram
// moving if frames stall. Neither clock requests data nor creates receipts.
const root=document.getElementById("olfxCommandCenterBlock");
const canvas=document.getElementById("nxDataCenter");
if(!root||!canvas||!canvas.getContext("2d"))return;
const map=canvas.parentElement;
const reduce=window.matchMedia("(prefers-reduced-motion: reduce)");
const deliveries=Array.from({length:6},()=>[]);
const sequence=deliveries.map((_,i)=>root.dataset["rx"+i]);
let shown=true,frame=0,draw=null,signature="",last=0,moving=false,rescue=0;
function ready(){
  return shown&&!document.hidden&&map.clientWidth>0&&map.clientHeight>0&&!root.closest("[hidden],.page.hidden");
}
function stop(){
  moving=false;
  if(frame)cancelAnimationFrame(frame);
  if(rescue)clearInterval(rescue);
  frame=rescue=0;
}
function paint(now){
  last=now;
  draw(now/1000,deliveries,reduce.matches);
}
function render(){
  frame=0;
  if(!moving||document.hidden||!shown)return;
  const now=performance.now();
  if(now-last>=(reduce.matches?50:1000/30)-1)paint(now);
  frame=requestAnimationFrame(render);
}
function fallback(){
  if(!moving||performance.now()-last<220)return;
  if(!ready()){sync();return}
  if(frame)cancelAnimationFrame(frame);
  frame=0;
  paint(performance.now());
  frame=requestAnimationFrame(render);
}
const makeLayer=(width,height)=>{
  const layer=document.createElement("canvas");
  layer.width=width;layer.height=height;
  return layer;
};
function sync(){
  const visible=ready();
  const now=performance.now()/1000;
  const permitted=root.dataset.nexusSignal==="on";
  const states=deliveries.map((queue,i)=>{
    const state=root.dataset["n"+i]||"unknown";
    const received=root.dataset["rx"+i];
    if(!visible||!permitted||!active(state))queue.length=0;
    else if(received&&sequence[i]!==received){
      queue.push(now);
      if(queue.length>6)queue.shift();
    }
    sequence[i]=received;
    return !permitted&&active(state)?"unknown":state;
  });
  if(!visible){stop();return}
  const compact=map.clientWidth<650;
  const geo=layout(compact);
  const ratio=Math.min(window.devicePixelRatio||1,2,1680/map.clientWidth);
  const width=Math.round(map.clientWidth*ratio),height=Math.round(map.clientHeight*ratio);
  const key=[width,height,compact,...states.map(s=>active(s)?"ok":s)].join("|");
  const rebuild=key!==signature;
  if(rebuild){
    signature=key;
    canvas.width=width;canvas.height=height;
    geo.units.forEach(([x,y],i)=>{
      const top=compact&&i<3;
      const labelY=top?31:y+66;
      map.style.setProperty("--nx-x"+i,100*x/geo.w+"%");
      map.style.setProperty("--nx-y"+i,100*labelY/geo.h+"%");
    });
    map.classList.toggle("nx-portrait",compact);
    draw=scene(canvas,compact,states,makeLayer);
  }
  if(!permitted||!states.some(active)){
    stop();draw(now,null);return;
  }
  if(rebuild||!moving)paint(performance.now());
  moving=true;
  if(!frame)frame=requestAnimationFrame(render);
  if(!rescue)rescue=setInterval(fallback,250);
}
reduce.addEventListener?.("change",sync);
const observer=new MutationObserver(sync);
observer.observe(root,{attributes:true,attributeFilter:["data-nexus-signal",...deliveries.flatMap((_,i)=>["data-n"+i,"data-rx"+i])]});
const panel=document.getElementById("nxConnection");
if(panel)observer.observe(panel,{attributes:true,attributeFilter:["hidden"]});
if(typeof ResizeObserver==="function")new ResizeObserver(sync).observe(map);
else window.addEventListener("resize",sync);
if(typeof IntersectionObserver==="function")new IntersectionObserver(entries=>{
  shown=entries[entries.length-1].isIntersecting;sync();
}).observe(map);
function wake(){shown=true;sync()}
document.addEventListener("visibilitychange",wake);
window.addEventListener("pageshow",wake);
canvas.addEventListener("contextrestored",()=>{signature="";wake()});
sync();
})();
