import { getVersion, isStandalone } from "../../version";
import type { Methods } from "../protocol";
import { PROTOCOL_VERSION } from "../protocol";
import type { RpcModule } from "../server";

export const methods: RpcModule["methods"] = {
  "app.hello": (): Methods["app.hello"]["result"] => ({
    protocol: PROTOCOL_VERSION,
    core: getVersion(),
    standalone: isStandalone(),
    platform: process.platform,
  }),
};
