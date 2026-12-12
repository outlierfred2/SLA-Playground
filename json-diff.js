/* Pure rubric comparison and merge operations, also usable from Node tests. */
(function(root) {
  "use strict";
  const MISSING = Symbol("missing");
  const own = (obj,key) => Object.hasOwn(obj,key) ? obj[key] : MISSING;
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const keys = (a,b) => [...new Set([...Object.keys(a),...Object.keys(b)])];
  function equal(a,b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v,i)=>equal(v,b[i]));
    if (object(a) && object(b)) return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
    return false;
  }
  function parse(text) {
    const data = JSON.parse(text.replace(/^\uFEFF/,""));
    const shape = Array.isArray(data) ? "array" : object(data) && Array.isArray(data.criteria) ? "criteria" : object(data) && object(data.rubric) && Array.isArray(data.rubric.criteria) ? "rubric" : null;
    if (!shape) throw new Error("Expected a criteria array, an object with criteria, or an object with rubric.criteria.");
    const container = shape === "rubric" ? data.rubric : data;
    const criteria = shape === "array" ? data : container.criteria;
    const byId = new Map();
    for (const [i,c] of criteria.entries()) {
      if (!object(c) || typeof c.id !== "string" || !c.id.trim()) throw new Error("Criterion "+(i+1)+" must have a nonblank string ID.");
      if (byId.has(c.id)) throw new Error("Duplicate criterion ID: "+c.id);
      byId.set(c.id,c);
    }
    return {data,shape,container,byId,ids:[...byId.keys()]};
  }
  const fields = (a,b,exclude=[]) => keys(a,b).filter(k=>!exclude.includes(k)).map(k=>({label:k,key:k,before:own(a,k),after:own(b,k)}));
  function compare(before,after) {
    if (before.shape !== after.shape) throw new Error("The two files must use the same JSON rubric structure.");
    const groups = [];
    const addGroup = (group) => {
      group.rows.forEach(r=>{r.changed=!equal(r.before,r.after);r.id=JSON.stringify([group.kind,group.id,r.key??r.label]);});
      groups.push(group);
    };
    if(before.shape==="rubric") addGroup({kind:"outer",id:"outer",title:"Document metadata",rows:fields(before.data,after.data,["rubric"])});
    if(before.shape!=="array") addGroup({kind:"metadata",id:"metadata",title:"Rubric metadata",rows:fields(before.container,after.container,["criteria"])});
    // Only require an order decision for a relative reorder of shared IDs.
    const commonBefore=before.ids.filter(id=>after.byId.has(id)), commonAfter=after.ids.filter(id=>before.byId.has(id));
    if(!equal(commonBefore,commonAfter)) addGroup({kind:"order",id:"order",title:"Criterion order",rows:[{label:"Order of shared criteria",before:commonBefore,after:commonAfter}]});
    for(const id of new Set([...before.ids,...after.ids])) {
      const a=before.byId.get(id), b=after.byId.get(id);
      const kind=!a?"added":!b?"removed":"criterion";
      addGroup({kind,id,title:b?.title||a?.title||id,rows:a&&b?fields(a,b,["id"]):[{label:"Entire criterion",before:a??MISSING,after:b??MISSING}]});
    }
    return {before,after,groups,changes:groups.flatMap(g=>g.rows.filter(r=>r.changed))};
  }
  const isCustom = choice => object(choice) && choice.kind === "custom" && Object.hasOwn(choice,"value");
  function customChoice(row,value) {
    // Whole-criterion edits must retain the identity used to align and order rows.
    if (row.label==="Entire criterion" && row.key===undefined) {
      const original=row.after===MISSING?row.before:row.after;
      if(!object(value)||value.id!==original.id)throw new Error("Keep the original criterion ID ("+original.id+").");
    }
    if(row.key===undefined&&row.label==="Order of shared criteria")throw new Error("Choose Before or After for the criterion order.");
    if(row.key==="answerOptions"&&(!Array.isArray(value)||value.some(option=>!object(option))))throw new Error("Rating options must be an array of objects.");
    return {kind:"custom",value:JSON.parse(JSON.stringify(value))};
  }
  // Preserve a decision only if it still applies to the same field and identical pair of values.
  function carryChoices(previous,next,choices) {
    const old=new Map((previous?.groups||[]).flatMap(g=>g.rows).map(r=>[r.id,r]));
    return new Map(next.groups.flatMap(g=>g.rows).filter(r=>{
      const prior=old.get(r.id);
      return prior&&choices.has(r.id)&&(r.changed||isCustom(choices.get(r.id)))&&equal(prior.before,r.before)&&equal(prior.after,r.after);
    }).map(r=>[r.id,choices.get(r.id)]));
  }
  function merge(model,choices) {
    if(model.changes.some(r=>choices.has(r.id)&&!["before","after"].includes(choices.get(r.id))&&!isCustom(choices.get(r.id)))) throw new Error("Invalid merge decision.");
    // Unresolved changes use Before without recording an approval.
    const choose=r=>{
      const choice=choices.get(r.id);
      return isCustom(choice)?customChoice(r,choice.value).value:r[choice||"before"];
    };
    const makeFields=rows=>Object.fromEntries(rows.map(r=>[r.key,choose(r)]).filter(([,v])=>v!==MISSING));
    const selected=new Map();
    for(const g of model.groups) {
      if(g.kind==="criterion") selected.set(g.id,{id:g.id,...makeFields(g.rows)});
      if(g.kind==="added"||g.kind==="removed") {
        const value=choose(g.rows[0]);
        if(value!==MISSING) selected.set(g.id,value);
      }
    }
    const orderGroup=model.groups.find(g=>g.kind==="order");
    const baseSide=orderGroup?(choices.get(orderGroup.rows[0].id)??"before"):"after";
    if(!["before","after"].includes(baseSide))throw new Error("Choose Before or After for the criterion order.");
    const base=model[baseSide].ids, other=model[baseSide==="before"?"after":"before"].ids;
    const order=base.filter(id=>selected.has(id));
    // Insert retained IDs absent from the primary ordering near their original neighbors.
    for(const [i,id] of other.entries()) {
      if(!selected.has(id)||order.includes(id)) continue;
      const next=other.slice(i+1).find(k=>order.includes(k));
      const prev=other.slice(0,i).reverse().find(k=>order.includes(k));
      order.splice(next!==undefined?order.indexOf(next):prev!==undefined?order.indexOf(prev)+1:order.length,0,id);
    }
    const criteria=order.map(id=>selected.get(id));
    if(model.before.shape==="array") return criteria;
    const metadata=makeFields(model.groups.find(g=>g.kind==="metadata").rows);
    const rubric={...metadata,criteria};
    return model.before.shape==="rubric"?{...makeFields(model.groups.find(g=>g.kind==="outer").rows),rubric}:rubric;
  }
  function display(value) {
    if(value===MISSING) return "Not present";
    return typeof value==="string"?value:JSON.stringify(value,null,2);
  }
  // Token LCS highlights edits without treating shifted unchanged paragraphs as changes.
  // Bound work for unusually long values; the overall changed-field indication still applies.
  function diffText(a,b) {
    const tokenize=s=>s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu)||[];
    const x=tokenize(a),y=tokenize(b), n=x.length,m=y.length;
    if(n*m>500000 || n+m>12000) return [[{text:a,changed:true}],[{text:b,changed:true}]];
    const dp=Array.from({length:n+1},()=>new Uint32Array(m+1));
    for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--) dp[i][j]=x[i]===y[j]?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
    const left=[],right=[];
    const push=(list,text,changed)=>{if(list.at(-1)?.changed===changed)list.at(-1).text+=text;else list.push({text,changed});};
    let i=0,j=0;
    while(i<n||j<m) {
      if(i<n&&j<m&&x[i]===y[j]){push(left,x[i++],false);push(right,y[j++],false);}
      else if(j===m||(i<n&&dp[i+1][j]>=dp[i][j+1]))push(left,x[i++],true);
      else push(right,y[j++],true);
    }
    return [left,right];
  }
  const api={MISSING,parse,compare,carryChoices,merge,display,diffText,isCustom,customChoice};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RubricJSONDiff=api;
})(globalThis);
