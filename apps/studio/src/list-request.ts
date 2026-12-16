import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
type Request = {action:"lists"|"users"|"backup"|"operations"} | {action:"refresh";id:string} | {action:"copy";sourceListId:string;targetListId:string;userIds:string[]};
function validate(value:unknown):Request {
  if (!value || typeof value!=="object") throw new Error("Invalid request");
  const v=value as Record<string,unknown>;
  const isId=(x:unknown):x is string=>typeof x==="string"&&/^\d{1,30}$/.test(x);
  switch(v.action){
    case "lists":case "users":case "backup":case "operations":return {action:v.action};
    case "refresh":if(isId(v.id))return {action:v.action,id:v.id};break;
    case "copy":if(isId(v.sourceListId)&&isId(v.targetListId)&&Array.isArray(v.userIds)&&v.userIds.length>0&&v.userIds.length<=80&&v.userIds.every(isId))return {action:v.action,sourceListId:v.sourceListId,targetListId:v.targetListId,userIds:v.userIds};break;
  }
  throw new Error("Invalid request");
}
export const listRequest = createServerFn({method:"POST"})
  .validator(validate)
  .handler(async ({data})=>{
    const token=(env as unknown as {LISTS_API_TOKEN?:string}).LISTS_API_TOKEN;
    if(!token) throw new Error("List Manager is not configured");
    const path=data.action==="refresh"?"/lists/"+data.id+"/refresh":data.action==="copy"?"/operations":"/"+data.action;
    const write=data.action==="refresh"||data.action==="copy";
    const response=await fetch("https://dev.mosaico.migos.club/v1"+path,{
      method:write?"POST":"GET",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:data.action==="copy"?JSON.stringify(data):undefined,
    });
    if(!response.ok) throw new Error("List API: "+response.status);
    return await response.json();
  });
