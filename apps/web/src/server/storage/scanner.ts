import "server-only";
import { Socket } from "node:net";
import { env } from "../env";

export type ScanResult = { status: "clean" } | { status: "infected"; signature: string } | { status: "error"; reason: string };

export interface MalwareScanner {
  name: string;
  scan(bytes: Buffer): Promise<ScanResult>;
}

// The industry-standard harmless test string every AV engine flags.
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/**
 * Development scanner. It is NOT antivirus: it only detects the EICAR test file
 * and active content in PDFs, so the infected-file path can be exercised.
 */
export const devScanner: MalwareScanner = {
  name: "dev-heuristic",
  async scan(bytes) {
    const text = bytes.toString("latin1");
    if (text.includes(EICAR)) return { status: "infected", signature: "EICAR-Test-File" };
    if (text.startsWith("%PDF") && /\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(text)) {
      return { status: "infected", signature: "PDF-Active-Content" };
    }
    return { status: "clean" };
  },
};

/** ClamAV via clamd's INSTREAM protocol. Enabled when CLAMAV_HOST is set. */
export function clamdScanner(host: string, port: number): MalwareScanner {
  return {
    name: "clamd",
    scan(bytes) {
      return new Promise<ScanResult>((resolveScan) => {
        const socket = new Socket();
        const chunks: Buffer[] = [];
        const done = (r: ScanResult) => {
          socket.destroy();
          resolveScan(r);
        };
        socket.setTimeout(20_000, () => done({ status: "error", reason: "clamd timeout" }));
        socket.on("error", (e) => done({ status: "error", reason: e.message }));
        socket.on("data", (d) => chunks.push(d));
        socket.on("end", () => {
          const reply = Buffer.concat(chunks).toString("utf8").replace(/\0/g, "").trim();
          if (reply.endsWith("OK")) done({ status: "clean" });
          else if (reply.endsWith("FOUND")) done({ status: "infected", signature: reply.replace(/^stream:\s*/, "").replace(/\s*FOUND$/, "") });
          else done({ status: "error", reason: reply || "empty clamd reply" });
        });
        socket.connect(port, host, () => {
          socket.write("zINSTREAM\0");
          for (let i = 0; i < bytes.length; i += 64 * 1024) {
            const chunk = bytes.subarray(i, i + 64 * 1024);
            const len = Buffer.alloc(4);
            len.writeUInt32BE(chunk.length);
            socket.write(len);
            socket.write(chunk);
          }
          socket.write(Buffer.alloc(4)); // zero-length chunk terminates the stream
        });
      });
    },
  };
}

export function scanner(): MalwareScanner {
  const e = env();
  if (e.CLAMAV_HOST) return clamdScanner(e.CLAMAV_HOST, e.CLAMAV_PORT);
  if (e.NODE_ENV === "production") {
    return { name: "none", scan: async () => ({ status: "error", reason: "No malware scanner configured (set CLAMAV_HOST)" }) };
  }
  return devScanner;
}

/** Detect file type from content, never from the client-supplied name or MIME. */
export function sniffType(bytes: Buffer): "application/pdf" | "image/jpeg" | "image/png" | null {
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}
