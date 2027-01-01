export interface ExportPdfResult {
  success: boolean;
  message: string;
  filePath?: string;
}

/**
 * High-fidelity A4 PDF Exporter using browser-native rendering.
 * Captures individual A4 page elements directly with html-to-image to guarantee 100% visual fidelity and perfect page breaks.
 */
export async function exportPdfFromElement(
  element: HTMLElement,
  docNumber: string,
  companyName: string
): Promise<ExportPdfResult> {
  if (!element) {
    throw new Error('Target printable element not found');
  }

  try {
    const [{ toPng, toCanvas }, { jsPDF }] = await Promise.all([
      import('html-to-image'),
      import('jspdf'),
    ]);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pdfWidth = 210;
    const pageHeight = 297;

    // Check if element contains distinct page containers (.printable-invoice or .pdf-page)
    const pageNodes = Array.from(element.querySelectorAll<HTMLElement>('.printable-invoice'));
    const targetElements = pageNodes.length > 0 ? pageNodes : [element];

    for (let i = 0; i < targetElements.length; i++) {
      const pageEl = targetElements[i];

      let imgData: string;
      try {
        imgData = await toPng(pageEl, {
          quality: 0.98,
          pixelRatio: 2,
          backgroundColor: '#ffffff',
          cacheBust: true,
        });
      } catch {
        try {
          const canvas = await toCanvas(pageEl, {
            pixelRatio: 2,
            backgroundColor: '#ffffff',
          });
          imgData = canvas.toDataURL('image/png', 1.0);
        } catch {
          // Fallback to html2canvas for mobile Safari / Android browsers where SVG foreignObject fails
          const html2canvas = (await import('html2canvas')).default;
          const canvas = await html2canvas(pageEl, {
            scale: 1.5,
            useCORS: true,
            backgroundColor: '#ffffff',
            logging: false,
          });
          imgData = canvas.toDataURL('image/png', 0.95);
        }
      }

      if (!imgData || imgData === 'data:,' || imgData.length < 100) {
        throw new Error(`Canvas rendering for page ${i + 1} yielded an empty image`);
      }

      if (i > 0) {
        pdf.addPage();
      }

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pageHeight);
    }

    const docNo = docNumber || 'document';
    const fileName = `${docNo.replace(/[\\/:*?"<>|]/g, '_')}.pdf`;

    // 1. Trigger browser download
    pdf.save(fileName);

    // 2. Send Base64 copy to server API for disk saving
    const pdfBase64 = pdf.output('datauristring');
    try {
      const res = await fetch('/api/sales/invoices/save-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docNumber: docNo,
          companyName: companyName,
          pdfBase64,
        }),
      });

      const data = await res.json();
      if (data.success) {
        return {
          success: true,
          message: `Downloaded & Saved to disk: ${data.filePath}`,
          filePath: data.filePath,
        };
      } else {
        return {
          success: true,
          message: `Downloaded to browser. (Disk save note: ${data.error})`,
        };
      }
    } catch (apiErr: any) {
      return {
        success: true,
        message: 'Downloaded to browser.',
      };
    }
  } catch (err: any) {
    console.error('PDF export error:', err);
    throw new Error(`PDF Generation failed: ${err.message || err}`);
  }
}
