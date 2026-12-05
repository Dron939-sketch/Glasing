function drawWinterHouse(ctx, feature, left, top, unit){
  const p=feature.points;
  const width=(feature.xmax-feature.xmin)/unit, depth=(feature.ymax-feature.ymin)/unit;
  const height=Math.min(12,Math.max(1,Math.sqrt(width*depth)*.16));
  const dx=-height*.55,dy=-height;
  const outline=new Path2D();
  outline.moveTo((p[0]-left)/unit,(p[1]-top)/unit);
  for(let i=2;i<p.length;i+=2)outline.lineTo((p[i]-left)/unit,(p[i+1]-top)/unit);
  outline.closePath();
  ctx.save();ctx.translate(height*.7,height*.46);ctx.fillStyle="rgba(87,108,135,.22)";ctx.fill(outline);ctx.restore();
  const warmFacade=(feature.xmin+feature.ymin)%3===0;
  // Extrude the actual footprint; height and facade colours are illustrative.
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length;
    const x=(p[i]-left)/unit,y=(p[i+1]-top)/unit;
    const x2=(p[j]-left)/unit,y2=(p[j+1]-top)/unit;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.lineTo(x2+dx,y2+dy);ctx.lineTo(x+dx,y+dy);ctx.closePath();
    ctx.fillStyle=Math.abs(x2-x)>Math.abs(y2-y)?(warmFacade?"#c3b394":"#b9b9b5"):"#9aa9b7";ctx.fill();
    const length=Math.hypot(x2-x,y2-y);
    if(height>4 && length>12){
      const count=Math.min(30,Math.floor(length/6));
      ctx.strokeStyle="#697f8e";ctx.lineWidth=1.4;ctx.beginPath();
      for(let k=0;k<count;k++){
        const t=(k+.5)/count,wx=x+(x2-x)*t,wy=y+(y2-y)*t;
        ctx.moveTo(wx+dx*.35,wy+dy*.35);ctx.lineTo(wx+dx*.62,wy+dy*.62);
      }
      ctx.stroke();
    }
  }
  ctx.save();ctx.translate(dx,dy);
  const ax=(feature.xmin-left)/unit,ay=(feature.ymin-top)/unit;
  const light=ctx.createLinearGradient(ax,ay,ax+Math.max(width,1),ay+Math.max(depth,1));
  light.addColorStop(0,"#fffefa");light.addColorStop(.58,"#edf1f7");light.addColorStop(1,"#cdd9e8");
  ctx.fillStyle=light;ctx.fill(outline);ctx.strokeStyle="#b6c3d2";ctx.lineWidth=.65;ctx.stroke(outline);
  if(Math.min(width,depth)>12){
    ctx.clip(outline);ctx.beginPath();
    if(width>depth){ctx.moveTo(ax+2,ay+depth*.5);ctx.lineTo(ax+width-2,ay+depth*.5);}
    else{ctx.moveTo(ax+width*.5,ay+2);ctx.lineTo(ax+width*.5,ay+depth-2);}
    ctx.strokeStyle="#dce3eb";ctx.stroke();
  }
  ctx.restore();
}


// Subtle wind-blown snow grain in a repeatable, seamless tile.
let snowPaper;
function winterGround(ctx){
  if(!snowPaper){
    const paper=document.createElement("canvas");paper.width=paper.height=128;
    const brush=paper.getContext("2d"),pixels=brush.createImageData(128,128);
    let seed=421;
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const tone=Math.round(3*Math.sin((x+2*y)*Math.PI/32)+5*(seed/4294967296-.5));
      const i=(128*y+x)*4;
      pixels.data.set([225+tone,233+tone,240+tone,255],i);
    }
    brush.putImageData(pixels,0,0);snowPaper=paper;
  }
  ctx.fillStyle=ctx.createPattern(snowPaper,"repeat");ctx.fillRect(0,0,256,256);
}
