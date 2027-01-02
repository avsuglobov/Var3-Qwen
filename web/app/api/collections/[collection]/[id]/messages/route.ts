import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { withTenantWorkspace } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { appendConversationMessageViaTransactionCore, communicationsCommandResponse } from "@/lib/server/tx/communications-runtime";

type Ctx={params:Promise<{id:string}>};
const schema=z.object({
 from:z.enum(["client","ai","human"]),
 text:z.string().min(1).max(10000),
 note:z.string().max(1000).nullable().optional()
});

export async function POST(req:Request,ctx:Ctx):Promise<Response>{
 return withTenantWorkspace(req,undefined,async()=>{
  try{
   if(process.env.AIWS_TXCORE_COMMUNICATIONS_ENABLED!=="true"){
    throw new ApiError("unavailable","Communications Transaction Core route is disabled");
   }
   const {id}=await ctx.params;
   const parsed=schema.safeParse(await readJsonBody(req));
   if(!parsed.success)throw new ApiError("validation",parsed.error.issues[0]?.message??"Некорректное сообщение");
   const result=await appendConversationMessageViaTransactionCore(req,id,parsed.data);
   return communicationsCommandResponse(result,201);
  }catch(error){return errorResponse(error)}
 });
}
