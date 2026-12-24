import path from "node:path";
import { installFileLog } from "./lib/appLog";

if (process.env.NODE_ENV === "production") installFileLog({ file: path.join(process.cwd(), "app.log") });
