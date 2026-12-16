import PDFDocument from 'pdfkit';

/**
 * Invoice PDF. Deliberately small: the printable invoice is the browser's job
 * (InvoiceViewPage), and this exists for email attachments and archiving.
 */
export function buildInvoicePdf(sale, items, { pharmacy, customer }) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));

  doc.fontSize(18).fillColor('#0f766e').text('MediTrack', { continued: false });
  doc.fontSize(9).fillColor('#444').text(pharmacy?.name || 'Pharmacy');
  doc.text(pharmacy?.address || '');
  doc.moveDown();

  doc.fontSize(13).fillColor('#111').text(`Invoice ${sale.invoice_no}`);
  doc.fontSize(9).fillColor('#444').text(`Date: ${String(sale.sale_date).slice(0, 10)}`);
  doc.text(`Customer: ${customer?.name || 'Walk-in'}`);
  doc.moveDown();

  const startX = 48;
  let y = doc.y;
  doc.fontSize(9).fillColor('#111');
  doc.text('Item', startX, y);
  doc.text('Batch', startX + 190, y);
  doc.text('Qty', startX + 270, y);
  doc.text('Rate', startX + 320, y);
  doc.text('Amount', startX + 400, y);
  y += 14;
  doc.moveTo(startX, y).lineTo(548, y).strokeColor('#ddd').stroke();
  y += 6;

  for (const item of items) {
    doc.fillColor('#222');
    doc.text(String(item.medicine_name || item.name || '').slice(0, 38), startX, y, { width: 180 });
    doc.text(String(item.batch_no || ''), startX + 190, y);
    doc.text(String(item.qty), startX + 270, y);
    doc.text(Number(item.unit_price).toFixed(2), startX + 320, y);
    doc.text(Number(item.line_total).toFixed(2), startX + 400, y);
    y += 16;
  }

  y += 8;
  doc.moveTo(startX, y).lineTo(548, y).strokeColor('#ddd').stroke();
  y += 10;
  doc.fontSize(10).fillColor('#111');
  doc.text(`Subtotal: ${Number(sale.subtotal).toFixed(2)}`, startX + 330, y);
  doc.text(`Discount: ${Number(sale.discount_total).toFixed(2)}`, startX + 330, y + 14);
  doc.text(`Tax: ${Number(sale.tax_total).toFixed(2)}`, startX + 330, y + 28);
  doc.fontSize(12).text(`Total: INR ${Number(sale.total).toFixed(2)}`, startX + 330, y + 46);

  doc.fontSize(8).fillColor('#777').text('Goods once sold are returnable within 7 days with this invoice.', 48, 760);
  doc.end();

  return new Promise((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
}
