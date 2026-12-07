"use strict";
// First sync after a login/reconnect is a baseline, not a notification.
class EGCOnlineTracker {
 constructor(){this.reset()}
 reset(){this.identity=null;this.previous=null}
 update(data){
  const accepted=new Map((data.friends||[]).filter(f=>f.accepted).map(f=>[f.id,{friend:f,online:Number(data.now)-Number(f.seen)<35}]));
  const result=[];
  if(this.identity===data.id&&this.previous)for(const [id,v] of accepted){if(v.online&&this.previous.has(id)&&!this.previous.get(id).online)result.push(v.friend)}
  this.identity=data.id;this.previous=accepted;return result;
 }
}
if(typeof module!=="undefined")module.exports=EGCOnlineTracker;
