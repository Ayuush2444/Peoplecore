import type { RequestHandler } from 'express';

const totals={ requests:0, clientErrors:0, serverErrors:0, totalMs:0 };
const boot=new Date().toISOString();

export const measure:RequestHandler=(req,res,next)=>{
  if(req.path==='/health'||req.path==='/ready'){next();return;}
  const start=performance.now();
  res.once('finish',()=>{
    const duration=performance.now()-start;
    totals.requests++;
    totals.totalMs+=duration;
    if(res.statusCode>=500)totals.serverErrors++;
    else if(res.statusCode>=400)totals.clientErrors++;
    if(!process.env.NODE_TEST_CONTEXT)console.log(JSON.stringify({
      event:'http_request',requestId:res.locals.requestId,method:req.method,
      status:res.statusCode,durationMs:Math.round(duration),
    }));
  });
  next();
};

export const metrics:RequestHandler=(_req,res)=>{
  res.json({data:{startedAt:boot, requests:totals.requests,clientErrors:totals.clientErrors,
    serverErrors:totals.serverErrors,meanResponseMs:totals.requests?Math.round(totals.totalMs/totals.requests):null}});
};

