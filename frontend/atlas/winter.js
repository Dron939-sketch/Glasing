function drawWinterHouse(ctx, feature, left, top, unit){
  const p=feature.points;
  const width=(feature.xmax-feature.xmin)/unit, depth=(feature.ymax-feature.ymin)/unit;
  const [number,levels]=winterDetail.houses[p[0]+","+p[1]]||["",0];
  const height=Math.min(38,Math.max(1,levels?levels*.65/unit:Math.sqrt(width*depth)*.17));
  const dx=-height*.55,dy=-height;
  const outline=new Path2D();
  outline.moveTo((p[0]-left)/unit,(p[1]-top)/unit);
  for(let i=2;i<p.length;i+=2)outline.lineTo((p[i]-left)/unit,(p[i+1]-top)/unit);
  outline.closePath();
  ctx.save();ctx.translate(height*.7,height*.46);ctx.fillStyle=isNight?"#111e3290":"rgba(87,108,135,.22)";ctx.fill(outline);ctx.restore();
  const warmFacade=(feature.xmin+feature.ymin)%3===0;
  // Extrude the actual footprint; height and facade colours are illustrative.
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length;
    const x=(p[i]-left)/unit,y=(p[i+1]-top)/unit;
    const x2=(p[j]-left)/unit,y2=(p[j+1]-top)/unit;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.lineTo(x2+dx,y2+dy);ctx.lineTo(x+dx,y+dy);ctx.closePath();
    const front=Math.abs(x2-x)>Math.abs(y2-y);
    ctx.fillStyle=isNight?(front?(warmFacade?"#66574c":"#445065"):"#293549"):(front?(warmFacade?"#c3b394":"#b9b9b5"):"#9aa9b7");ctx.fill();
    const length=Math.hypot(x2-x,y2-y);
    if(height>4 && length>12){
      const count=Math.min(30,Math.floor(length/6));
      ctx.strokeStyle=isNight?(warmFacade?"#ffd79b":"#e9b87c"):"#697f8e";ctx.lineWidth=1.4;ctx.beginPath();
      for(let k=0;k<count;k++){
        const t=(k+.5)/count,wx=x+(x2-x)*t,wy=y+(y2-y)*t;
        const floors=Math.min(4,Math.max(1,Math.floor(height/4)));
        for(let row=0;row<floors;row++){
          if(isNight && (feature.xmin+k*7+row*13+i)%5<2)continue;
          const h=(row+.28)/floors;
          ctx.moveTo(wx+dx*h,wy+dy*h);ctx.lineTo(wx+dx*(h+.38/floors),wy+dy*(h+.38/floors));
        }
      }
      ctx.stroke();
    }
  }
  ctx.save();ctx.translate(dx,dy);
  const ax=(feature.xmin-left)/unit,ay=(feature.ymin-top)/unit;
  const light=ctx.createLinearGradient(ax,ay,ax+Math.max(width,1),ay+Math.max(depth,1));
  light.addColorStop(0,(isNight?"#96acc8":"#fffefa"));light.addColorStop(.58,(isNight?"#7186a4":"#edf1f7"));light.addColorStop(1,(isNight?"#4e607e":"#cdd9e8"));
  ctx.fillStyle=light;ctx.fill(outline);ctx.strokeStyle=(isNight?"#697d98":"#b6c3d2");ctx.lineWidth=.65;ctx.stroke(outline);
  if(Math.min(width,depth)>12){
    ctx.clip(outline);
    let angle=0,longest=0;
    for(let i=2;i<p.length;i+=2){
      const vx=p[i]-p[i-2],vy=p[i+1]-p[i-1],len=vx*vx+vy*vy;
      if(len>longest){longest=len;angle=Math.atan2(vy,vx);}
    }
    ctx.save();ctx.translate(ax+width/2,ay+depth/2);ctx.rotate(angle);
    const span=Math.hypot(width,depth);
    const slope=ctx.createLinearGradient(0,-span*.25,0,span*.24);
    slope.addColorStop(0,"#ffffff00");slope.addColorStop(.49,"#ffffff50");
    slope.addColorStop(.51,"#9eb2ca4d");slope.addColorStop(1,"#e9eef429");
    ctx.fillStyle=slope;ctx.fillRect(-span,-span,2*span,2*span);
    if(span>42){
      ctx.fillStyle="#a4afbb";ctx.fillRect(-span*.13,2,3.5,2.2);
      ctx.fillStyle="#fafbfa";ctx.fillRect(-span*.13-.8,.9,3.5,2);
    }
    ctx.restore();
  }
  if(number && Math.min(width,depth)>18 && number.length<8){
    ctx.fillStyle=(isNight?"#e1ebf8":"#596777");ctx.font="500 10px Segoe UI,sans-serif";ctx.textAlign="center";
    ctx.fillText(number,ax+width/2,ay+depth/2+3);
  }
  ctx.restore();
}


// Subtle wind-blown snow grain in a repeatable, seamless tile.
const snowPapers=[];
function winterGround(ctx){
  const index=isNight?1:0;
  if(!snowPapers[index]){
    const paper=document.createElement("canvas");paper.width=paper.height=128;
    const brush=paper.getContext("2d"),pixels=brush.createImageData(128,128);
    let seed=421;
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const tone=Math.round(1.2*Math.sin((x+2*y)*Math.PI/32)+8*(seed/4294967296-.5));
      const i=(128*y+x)*4;
      pixels.data.set(isNight?[40+tone,56+tone,77+tone,255]:[225+tone,233+tone,240+tone,255],i);
    }
    brush.putImageData(pixels,0,0);snowPapers[index]=paper;
  }
  ctx.fillStyle=ctx.createPattern(snowPapers[index],"repeat");ctx.fillRect(0,0,256,256);
}
const parkAreas=winterDetail.parks.map(([kind,points])=>{
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {kind,points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)};
});
function winterTree(ctx,x,y,size,seed){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  ctx.fillStyle="#71809628";ctx.beginPath();ctx.ellipse(1,1,5,1.2,.34,0,Math.PI*2);ctx.fill();
  function branch(x,y,angle,length,level){
    const ex=x+Math.cos(angle)*length,ey=y+Math.sin(angle)*length;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.lineWidth=.19+level*.15;ctx.strokeStyle=isNight?(level>2?"#172536":"#657c91"):(level>2?"#797d80":"#91979c");ctx.stroke();
    if(level){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const bend=.38+seed/4294967296*.5;
      branch(ex,ey,angle-bend,length*.71,level-1);
      branch(ex,ey,angle+bend*.85,length*.77,level-1);
    }
  }
  branch(0,0,-1.65,3.8,4);ctx.restore();
}
function winterLandscape(ctx,left,top,unit,z){
  if(z<13)return;
  const right=left+256*unit,bottom=top+256*unit;
  for(const park of parkAreas){
    if(park.minX>right||park.maxX<left||park.minY>bottom||park.maxY<top)continue;
    const path=new Path2D();
    park.points.forEach(([x,y],i)=>{const px=(x-left)/unit,py=(y-top)/unit;if(i)path.lineTo(px,py);else path.moveTo(px,py);});
    path.closePath();ctx.fillStyle=isNight?(park.kind==="pitch"?"#374b5c":"#283f48"):(park.kind==="pitch"?"#bccbd0":"#d9e3e2");ctx.fill(path);
    if(z<16||!["park","garden","wood","forest"].includes(park.kind))continue;
    ctx.save();ctx.clip(path);
    for(let x=Math.floor(left/19)*19-19;x<=right+19;x+=19){
      for(let y=Math.floor(top/19)*19-19;y<=bottom+19;y+=19){
        const seed=(Math.imul(x,73856093)^Math.imul(y,19349663))>>>0;
        winterTree(ctx,(x+seed%13-left)/unit,(y+(seed>>>8)%13-top)/unit,Math.min(3,.75/unit),seed);
      }
    }
    ctx.restore();
  }
  if(z>=16)for(const [x,y] of winterDetail.trees){
    if(x>=left-20&&x<right+20&&y>=top-20&&y<bottom+20)winterTree(ctx,(x-left)/unit,(y-top)/unit,Math.min(3,1/unit),x+y);
  }
}

// Decorative roadside light pools are tied to road geometry, including across tile edges.
let roadLamp;
function drawRoadLights(ctx,points,left,top,unit){
  if(!roadLamp){
    roadLamp=document.createElement("canvas");roadLamp.width=roadLamp.height=32;
    const brush=roadLamp.getContext("2d"),light=brush.createRadialGradient(16,16,0,16,16,16);
    light.addColorStop(0,"#fff0bd");light.addColorStop(.12,"#ffd59d99");
    light.addColorStop(.42,"#ffc68240");light.addColorStop(1,"#ffd08a00");
    brush.fillStyle=light;brush.fillRect(0,0,32,32);
  }
  let next=12;
  const radius=Math.min(15,Math.max(5,5/unit));
  for(let i=2;i<points.length;i+=2){
    const dx=points[i]-points[i-2],dy=points[i+1]-points[i-1],length=Math.hypot(dx,dy);
    for(;next<length;next+=40){
      const x=(points[i-2]+dx*next/length-left)/unit+dy/length*3;
      const y=(points[i-1]+dy*next/length-top)/unit-dx/length*3;
      if(x>=-radius&&x<256+radius&&y>=-radius&&y<256+radius)ctx.drawImage(roadLamp,x-radius,y-radius,radius*2,radius*2);
    }
    next-=length;
  }
}
