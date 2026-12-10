import { createFileRoute } from "@tanstack/react-router";
import { lazy,Suspense } from "react";
const OperationsPortal=lazy(()=>import("@/features/demarchi/operations-portal").then(m=>({default:m.OperationsPortal})));
export const Route=createFileRoute("/gestao-chamados")({ssr:false,head:()=>({meta:[{title:"Pulsar One | Gestão operacional"}]}),component:()=> <Suspense fallback={<p role="status">Carregando gestão operacional…</p>}><OperationsPortal/></Suspense>});
