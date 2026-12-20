(function () {
  "use strict";
  var TG=window.TG,BK=window.BrandKit,$=function(id){return document.getElementById(id);};
  var root=$("certificate-root"),preview=$("cert-preview"),printArea=$("cert-print-area");
  if(!root||!TG||!BK)return;
  var fields=["company","recipient","title","description","course","date","issuer","serial"];
  var records=[],brand=null;
  var ns="http://www.w3.org/2000/svg";
  function val(id){return $( "cert-"+id).value;}
  function esc(value){return String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");}
  function safeBrandLogo(value){var data=String(value||"");return data.length<=1000000&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/i.test(data)?data:"";}
  function randomSerial(){var bytes=new Uint8Array(5);crypto.getRandomValues(bytes);return "CERT-"+new Date().getFullYear()+"-"+Array.prototype.map.call(bytes,function(b){return b.toString(16).padStart(2,"0");}).join("").toUpperCase();}
  function getSettings(){var result={};fields.forEach(function(id){result[id]=val(id);});result.template=$("cert-template").value;result.orientation=$("cert-orientation").value;result.accent=$("cert-accent").value;return result;}
  function setSettings(data){fields.forEach(function(id){if(data[id]!=null)$( "cert-"+id).value=data[id];});if(data.template)$("cert-template").value=data.template;if(data.orientation)$("cert-orientation").value=data.orientation;if(data.accent)$("cert-accent").value=data.accent;render();}
  function activeColors(){var style=getComputedStyle(root.querySelector(".cert-workspace"));return {primary:style.getPropertyValue("--brand-primary").trim()||"#315b86",secondary:style.getPropertyValue("--brand-secondary").trim()||"#2f8b83",accent:val("accent")||style.getPropertyValue("--brand-accent").trim()||"#c69b4c"};}
  function svgMarkup(data,customRecord){
    var orientation=data.orientation||"landscape",w=orientation==="portrait"?794:1123,h=orientation==="portrait"?1123:794;
    var scale=w/1123,colors=activeColors(),primary=colors.primary,secondary=colors.secondary,accent=data.accent||colors.accent;
    var company=customRecord&&customRecord.company?customRecord.company:data.company;
    var recipient=customRecord&&customRecord.name?customRecord.name:data.recipient;
    var course=customRecord&&customRecord.course?customRecord.course:data.course;
    var date=customRecord&&customRecord.date?customRecord.date:data.date;
    var serial=customRecord&&customRecord.serial?customRecord.serial:data.serial;
    var logoData=safeBrandLogo(brand&&brand.logoData);
    var logo=logoData?'<image href="'+logoData+'" x="'+(w/2-48*scale)+'" y="'+(h*.055)+'" width="'+(96*scale)+'" height="'+(78*scale)+'" preserveAspectRatio="xMidYMid meet"/>':'<circle cx="'+(w/2)+'" cy="'+(h*.105)+'" r="'+(34*scale)+'" fill="'+primary+'"/><text x="'+(w/2)+'" y="'+(h*.105+12*scale)+'" text-anchor="middle" font-size="'+(33*scale)+'" fill="#fff" font-weight="700">'+esc((company||"ش").slice(0,1))+'</text>';
    var titleY=h*.36, recipientY=h*.53, descY=h*.625, courseY=h*.705, footerY=h*.875;
    var border="",decor="";
    if(data.template==="classic"){
      border='<rect x="22" y="22" width="'+(w-44)+'" height="'+(h-44)+'" rx="5" fill="none" stroke="'+accent+'" stroke-width="4"/><rect x="36" y="36" width="'+(w-72)+'" height="'+(h-72)+'" rx="3" fill="none" stroke="'+primary+'" stroke-width="1.5"/>';
      decor='<path d="M55 120 H'+(w-55)+' M55 '+(h-120)+' H'+(w-55)+'" stroke="'+accent+'" stroke-width="2"/><circle cx="70" cy="70" r="9" fill="'+accent+'"/><circle cx="'+(w-70)+'" cy="70" r="9" fill="'+accent+'"/><circle cx="70" cy="'+(h-70)+'" r="9" fill="'+accent+'"/><circle cx="'+(w-70)+'" cy="'+(h-70)+'" r="9" fill="'+accent+'"/>';
    } else if(data.template==="minimal"){
      border='<rect x="24" y="24" width="'+(w-48)+'" height="'+(h-48)+'" rx="2" fill="none" stroke="'+primary+'" stroke-width="2"/>';
      decor='<rect x="24" y="24" width="13" height="'+(h-48)+'" fill="'+primary+'"/><path d="M'+(w*.28)+' '+(titleY+28)+' H'+(w*.72)+'" stroke="'+accent+'" stroke-width="3"/>';
    } else {
      border='<rect x="22" y="22" width="'+(w-44)+'" height="'+(h-44)+'" rx="25" fill="none" stroke="'+primary+'" stroke-width="3"/>';
      decor='<path d="M22 125 Q'+(w*.5)+' 25 '+(w-22)+' 125" fill="none" stroke="'+accent+'" stroke-width="6"/><circle cx="60" cy="60" r="15" fill="'+secondary+'" opacity=".22"/><circle cx="'+(w-60)+'" cy="'+(h-60)+'" r="22" fill="'+accent+'" opacity=".18"/>';
    }
    var textStyle='font-family:IBM Plex Sans Arabic,Tahoma,sans-serif;direction:rtl;unicode-bidi:plaintext;';
    function wrapLines(value, limit, maxLines) {
      var words=String(value||"").trim().split(/\s+/).filter(Boolean),lines=[],line="";
      words.forEach(function(word){
        if(word.length>limit){
          if(line){lines.push(line);line="";}
          for(var p=0;p<word.length;p+=limit)lines.push(word.slice(p,p+limit));
        }else if(!line)line=word;
        else if(line.length+1+word.length<=limit)line+=" "+word;
        else{lines.push(line);line=word;}
      });
      if(line)lines.push(line);
      if(!lines.length)lines=[""];
      if(lines.length>maxLines){lines=lines.slice(0,maxLines);var last=lines[maxLines-1];lines[maxLines-1]=last.length>limit-1?last.slice(0,limit-1)+"…":last+"…";}
      return lines;
    }
    function textBlock(value,x,y,limit,maxLines,size,fill,weight,lineHeight) {
      var lines=wrapLines(value,limit,maxLines),spans=lines.map(function(line,index){
        return '<tspan x="'+x+'" dy="'+(index===0?0:lineHeight)+'">'+esc(line)+'</tspan>';
      }).join("");
      return '<text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="'+size+'" font-weight="'+(weight||500)+'" fill="'+fill+'" style="'+textStyle+'">'+spans+'</text>';
    }
    return '<svg xmlns="'+ns+'" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'"><defs><linearGradient id="cert-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f9fafc"/></linearGradient></defs><rect width="'+w+'" height="'+h+'" fill="url(#cert-bg)"/>'+border+decor+
      logo+
      textBlock(company||"اسم الشركة",w/2,h*.245,34,1,29*scale,primary,700,32*scale)+
      textBlock(data.title||"شهادة شكر وتقدير",w/2,titleY,31,2,41*scale,primary,700,44*scale)+
      '<path d="M'+(w*.38)+' '+(titleY+55*scale)+' H'+(w*.62)+'" stroke="'+accent+'" stroke-width="'+(3*scale)+'" stroke-linecap="round"/>'+
      '<text x="'+(w/2)+'" y="'+(recipientY-50*scale)+'" text-anchor="middle" font-size="'+(22*scale)+'" fill="#64748b" style="'+textStyle+'">تُمنح هذه الشهادة إلى</text>'+
      textBlock(recipient||"اسم المستفيد",w/2,recipientY,22,2,38*scale,accent,700,40*scale)+
      textBlock(data.description||"تقديرًا للجهود والإنجازات المتميزة.",w/2,descY,62,3,18*scale,"#475569",500,23*scale)+
      textBlock(course||"اسم الدورة أو المناسبة",w/2,courseY,35,1,20*scale,secondary,700,24*scale)+
      '<path d="M'+(w*.18)+' '+footerY+' H'+(w*.36)+' M'+(w*.64)+' '+footerY+' H'+(w*.82)+'" stroke="'+primary+'" stroke-width="1.4"/>'+
      '<text x="'+(w*.27)+'" y="'+(footerY+28*scale)+'" text-anchor="middle" font-size="'+(17*scale)+'" fill="#475569" style="'+textStyle+'">'+esc(date||"تاريخ الإصدار")+'</text>'+
      '<text x="'+(w*.73)+'" y="'+(footerY+28*scale)+'" text-anchor="middle" font-size="'+(17*scale)+'" fill="#475569" style="'+textStyle+'">'+esc(data.issuer||"المسؤول")+'</text>'+
      '<text x="'+(w/2)+'" y="'+(h*.96)+'" text-anchor="middle" font-size="'+(12*scale)+'" fill="#94a3b8" style="'+textStyle+'">الرقم التسلسلي: '+esc(serial||"—")+'</text></svg>';
  }
  function render(){var data=getSettings();var orientation=data.orientation;preview.setAttribute("viewBox",orientation==="portrait"?"0 0 794 1123":"0 0 1123 794");preview.innerHTML=svgMarkup(data);$("cert-preview-size").textContent=orientation==="portrait"?"A4 رأسي":"A4 أفقي";$("cert-brand-status").textContent=brand?"الهوية المعتمدة: "+(brand.name||"بدون اسم"):"لم يتم اختيار هوية بصرية بعد.";}
  function download(blob,name){var url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1500);}
  function source(){return new XMLSerializer().serializeToString(preview);}
  function renderPrint(pages,orientation){
    printArea.innerHTML="";printArea.dataset.orientation=orientation;
    pages.forEach(function(svg){var page=document.createElement("div");page.className="cert-print-page";page.innerHTML=svg;printArea.appendChild(page);});
  }
  function printPages(pages,orientation){
    renderPrint(pages,orientation);
    window.setTimeout(function(){window.print();},80);
  }
  window.addEventListener("afterprint",function(){printArea.innerHTML="";});
  $("cert-print").addEventListener("click",function(){var data=getSettings();printPages([source()],data.orientation);});
  $("cert-export-svg").addEventListener("click",function(){download(new Blob([source()],{type:"image/svg+xml;charset=utf-8"}),(val("recipient")||"certificate")+".svg");});
  $("cert-export-png").addEventListener("click",function(){
    var blob=new Blob([source()],{type:"image/svg+xml;charset=utf-8"}),url=URL.createObjectURL(blob),image=new Image();
    image.onload=function(){var view=preview.viewBox.baseVal,canvas=document.createElement("canvas");canvas.width=view.width*2;canvas.height=view.height*2;var ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);canvas.toBlob(function(result){if(result)download(result,(val("recipient")||"certificate")+".png");URL.revokeObjectURL(url);},"image/png");};
    image.onerror=function(){URL.revokeObjectURL(url);$("cert-save-status").textContent="تعذّر تصدير PNG؛ جرّب SVG.";};image.src=url;
  });
  function parseCsv(text){
    var rows=[],row=[],cell="",quoted=false;
    for(var i=0;i<text.length;i++){
      var ch=text[i],next=text[i+1];
      if(ch==='"'&&quoted&&next==='"'){cell+='"';i++;}
      else if(ch==='"')quoted=!quoted;
      else if(ch===","&&!quoted){row.push(cell);cell="";}
      else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&next==="\n")i++;row.push(cell);if(row.some(function(v){return v.trim();}))rows.push(row);row=[];cell="";}
      else cell+=ch;
    }
    row.push(cell);if(row.some(function(v){return v.trim();}))rows.push(row);
    return rows;
  }
  $("cert-csv").addEventListener("change",function(){
    var file=this.files&&this.files[0];if(!file)return;
    var reader=new FileReader();reader.onload=function(){
      try{
        var rows=parseCsv(String(reader.result||"").replace(/^\uFEFF/,""));
        if(!rows.length)throw new Error("الملف فارغ.");
        var headers=rows[0].map(function(v){return v.trim().toLowerCase();});
        var nameIndex=headers.findIndex(function(v){return /^(name|recipient|full.?name|الاسم|اسم المستفيد)$/.test(v);});
        var courseIndex=headers.findIndex(function(v){return /^(course|event|الدورة|المناسبة)$/.test(v);});
        var dateIndex=headers.findIndex(function(v){return /^(date|التاريخ)$/.test(v);});
        var hasHeader=nameIndex>=0;
        if(!hasHeader)nameIndex=0;
        records=rows.slice(hasHeader?1:0).map(function(r){return {name:(r[nameIndex]||"").trim(),course:courseIndex>=0?(r[courseIndex]||"").trim():"",date:dateIndex>=0?(r[dateIndex]||"").trim():""};}).filter(function(r){return r.name;});
        if(!records.length)throw new Error("لم يتم العثور على أسماء. استخدم عمودًا باسم name أو الاسم.");
        $("cert-batch-status").textContent="تم استيراد "+records.length+" اسمًا. ستُنشأ شهادة مستقلة لكل اسم.";
        $("cert-batch-print").disabled=false;
      }catch(error){records=[];$("cert-batch-status").textContent=error.message;$("cert-batch-print").disabled=true;}
    };reader.readAsText(file,"utf-8");this.value="";
  });
  $("cert-batch-print").addEventListener("click",function(){
    if(!records.length)return;
    var data=getSettings(),pages=records.map(function(record,index){return svgMarkup(data,{name:record.name,course:record.course||data.course,date:record.date||data.date,serial:(data.serial||"CERT")+"-"+String(index+1).padStart(3,"0")});});
    printPages(pages,data.orientation);
  });
  function currentName(){return val("title")+" — "+(val("company")||"تصميم شهادة");}
  function saveDesign(){
    var project={id:window.certProjectId||BK.randomId("cert_"),name:currentName(),settings:getSettings()};
    return BK.saveProject("certificates",project).then(function(){window.certProjectId=project.id;$("cert-save-status").textContent="تم حفظ التصميم محليًا على هذا الجهاز.";return refreshProjects();}).catch(function(error){$("cert-save-status").textContent=error.message||"تعذّر حفظ التصميم.";});
  }
  function refreshProjects(){return BK.listProjects("certificates").then(function(items){var select=$("cert-projects"),current=select.value;select.innerHTML='<option value="">اختر تصميمًا محفوظًا</option>';items.forEach(function(item){var op=document.createElement("option");op.value=item.id;op.textContent=item.name||"تصميم شهادة";select.appendChild(op);});if(items.some(function(item){return item.id===current;}))select.value=current;});}
  $("cert-save").addEventListener("click",saveDesign);
  $("cert-load").addEventListener("click",function(){var id=$("cert-projects").value;if(!id)return;BK.getProject("certificates",id).then(function(item){if(!item)return;window.certProjectId=item.id;setSettings(item.settings||{});$("cert-save-status").textContent="تم فتح التصميم المحفوظ.";});});
  $("cert-delete").addEventListener("click",function(){var id=$("cert-projects").value;if(!id)return;if(!window.confirm("حذف هذا التصميم من الجهاز؟"))return;BK.deleteProject("certificates",id).then(refreshProjects).then(function(){$("cert-save-status").textContent="تم حذف التصميم.";});});
  $("cert-new-number").addEventListener("click",function(){$("cert-serial").value=randomSerial();render();});
  fields.concat(["template","orientation","accent"]).forEach(function(id){$("cert-"+id).addEventListener("input",render);$("cert-"+id).addEventListener("change",render);});
  function init(){
    if(!TG.loggedIn()){TG.goLogin();return;}
    TG.allowedIds().then(function(ids){
      if(ids.indexOf("certificates")<0){var gate=$("cert-access");gate.hidden=false;gate.appendChild(TG.deniedCard());root.querySelector(".cert-workspace").hidden=true;return;}
      $("cert-date").value=new Date().toISOString().slice(0,10);$("cert-serial").value=randomSerial();
      BK.mount($("cert-brand-kit"),{onApply:function(value){brand=value;if(value){$("cert-accent").value=value.accent||((value.palette||[])[2])||$("cert-accent").value;if(!val("company")||val("company")==="اسم الشركة")$("cert-company").value=value.name||"";}render();}});
      BK.getActive().then(function(value){brand=value;if(value){BK.applyTo(root.querySelector(".cert-workspace"),value);$("cert-accent").value=value.accent||((value.palette||[])[2])||$("cert-accent").value;if(!val("company")||val("company")==="اسم الشركة")$("cert-company").value=value.name||"";}render();});
      refreshProjects();render();
    });
  }
  init();
})();