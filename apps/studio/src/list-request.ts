import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { z } from "zod";

const request = z.discriminatedUnion("action", [
  z.object({action:z.literal("lists")}),
  z.object({action:z.literal("users")}),
  z.object({action:z.literal("backup")}),
  z.object({action:z.literal("operations")}),
  z.object({action:z.literal("refresh"),id:z.string().regex(/^\d+$/)}),
  z.object({action:z.literal("copy"),sourceListId:z.string().regex(/^\d+$/),targetListId:z.string().regex(/^\d+$/),userIds:z.array(z.string().regex(/^\d+$/)).min(1).max(80)}),
]);
export const listRequest = createServerFn({method:"POST"})
  .inputValidator((value:unknown)=>request.parse(value))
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
