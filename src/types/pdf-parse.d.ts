declare module "pdf-parse/lib/pdf-parse.js" {
  export interface PdfTextItem {
    str: string;
    transform: number[];
  }
  export interface PdfPageData {
    getTextContent(): Promise<{ items: PdfTextItem[] }>;
  }
  export interface PdfParseOptions {
    pagerender?: (pageData: PdfPageData) => Promise<string>;
  }
  export interface PdfParseResult {
    numpages: number;
    text: string;
  }
  export default function pdfParse(dataBuffer: Buffer, options?: PdfParseOptions): Promise<PdfParseResult>;
}
