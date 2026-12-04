import PDFDocument from 'pdfkit';
import type { Response } from 'express';

type Item = { label:string; amount:string };
type Slip = {
  employee_name:string; employee_code:string; start_day:string; end_day:string;
  result:{ earnings:Item[]; deductions:Item[]; gross:string; total_deductions:string; net:string; ruleset:string };
};

export function streamPayslip(res:Response, slip:Slip, filename:string) {
  res.setHeader('Content-Type','application/pdf');
  res.attachment(filename);
  const doc=new PDFDocument({size:'A4',margin:52});
  doc.on('error',error=>res.destroy(error));
  doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(25).fillColor('#14624c').text('PeopleCore');
  doc.moveDown(.5).fontSize(18).fillColor('#17282a').text('Payslip');
  doc.moveDown().font('Helvetica').fontSize(11).text(`${slip.employee_name}  |  ${slip.employee_code}`);
  doc.text(`Pay period: ${slip.start_day} to ${slip.end_day}`);
  doc.moveDown().fontSize(10).fillColor('#536663').text('Synthetic payroll. Amounts shown in demo currency units.');
  const section=(label:string,items:Item[])=>{
    doc.moveDown().font('Helvetica-Bold').fontSize(13).fillColor('#14624c').text(label);
    doc.moveDown(.3).font('Helvetica').fontSize(11).fillColor('#17282a');
    for(const item of items) doc.text(`${item.label}: ${item.amount}`);
  };
  section('Earnings',slip.result.earnings);
  section('Deductions',slip.result.deductions);
  section('Calculation summary',[
    {label:'Gross',amount:slip.result.gross},
    {label:'Total deductions',amount:slip.result.total_deductions},
    {label:'Net',amount:slip.result.net},
  ]);
  doc.moveDown().fontSize(9).text(`Ruleset: ${slip.result.ruleset} | Two decimal places, half-up`);
  doc.end();
}

