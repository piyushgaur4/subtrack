import * as brands from "simple-icons";
import fs from "node:fs";
fs.writeFileSync(
  "catalog.json",
  JSON.stringify(Object.values(brands).map((b) => [b.title, b.hex, b.path])),
);
