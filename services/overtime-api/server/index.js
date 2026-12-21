import Fastify from "fastify";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import {pool} from "./db.js";
import {registerRoutes} from "./routes.js";
const app=Fastify({logger:true,bodyLimit:1024*1024,trustProxy:true});
const jwtSecret=String(process.env.JWT_SECRET||""),gatewaySecret=String(process.env.OVERTIME_GATEWAY_SECRET||"");
if(jwtSecret.length<32)throw new Error("JWT_SECRET must contain at least 32 characters.");
if(gatewaySecret.length<32)throw new Error("OVERTIME_GATEWAY_SECRET must contain at least 32 characters.");
function equalSecret(a,b){const x=Buffer.from(String(a||"")),y=Buffer.from(String(b||""));if(x.length!==y.length)return false;let n=0;for(let i=0;i<x.length;i++)n|=x[i]^y[i];return n===0;}
await app.register(helmet);await app.register(jwt,{secret:jwtSecret});await app.register(rateLimit,{global:false});
app.addHook("onRequest",async(req,reply)=>{if(req.url==="/health")return;if(!equalSecret(req.headers["x-overtime-gateway-secret"],gatewaySecret))return reply.code(403).send({error:{message:"طلب غير مصرح به من بوابة مركز الأدوات."}});});
app.get("/health",async()=>{await pool.query("SELECT 1");return {ok:true,database:"connected",service:"tools-center-overtime"};});
await registerRoutes(app);
app.setNotFoundHandler((req,reply)=>reply.code(404).send({error:{message:"المسار غير موجود."}}));
app.setErrorHandler((e,req,reply)=>{req.log.error(e);const m={"23P01":[409,"قد تم صرف أو تسجيل أيام الإضافي لهذا الموظف في هذه الفترة مسبقاً"],"23505":[409,"القيمة مسجلة مسبقاً ولا يمكن تكرارها."],"23503":[400,"لا يمكن استخدام سجل غير موجود أو غير تابع للشركة."],"23514":[400,"البيانات تخالف قيداً من قيود النظام."]};if(m[e.code])return reply.code(m[e.code][0]).send({error:{message:m[e.code][1]}});return reply.code(e.statusCode||500).send({error:{message:e.statusCode&&e.statusCode<500?e.message:"حدث خطأ داخلي. راجع سجل الخدمة."}});});
await app.listen({port:Number(process.env.PORT||3000),host:String(process.env.HOST||"0.0.0.0")});
const stop=async()=>{await app.close();await pool.end();process.exit(0);};process.on("SIGINT",stop);process.on("SIGTERM",stop);