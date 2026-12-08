import { describe,it,expect } from "vitest";
import { validateDocumentSelection, certificateEligible } from "./document-model";
import type { DemTicket } from "./domain";
const base = {id:"1",status:"aberto",resolution:"",archived_at:null} as DemTicket;
describe("document eligibility",()=>{
  it("permits reports for open and canceled OS",()=>{expect(()=>validateDocumentSelection("report",[base,{...base,id:"2",status:"cancelado"}])).not.toThrow()});
  it("certifies only completed orders with recorded execution",()=>{
    expect(certificateEligible(base)).toBe(false);
    expect(certificateEligible({...base,status:"concluido",resolution:""})).toBe(false);
    expect(certificateEligible({...base,status:"concluido",resolution:"Reparo executado"})).toBe(true);
    expect(()=>validateDocumentSelection("certificate",[base])).toThrow();
  });
  it("rejects empty, duplicate and archived selections",()=>{
    expect(()=>validateDocumentSelection("report",[])).toThrow();
    expect(()=>validateDocumentSelection("report",[base,base])).toThrow();
    expect(()=>validateDocumentSelection("report",[{...base,archived_at:"2026-12-08"}])).toThrow();
  });
});
