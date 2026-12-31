import Image from "next/image";
import { mastheadAsset } from "@/lib/page-metadata";

export function MorningMark() {
  return <Image unoptimized className="morning-mark" alt="" aria-hidden="true"
    src={mastheadAsset("mail-icon.svg")} width={40} height={40} loading="eager" />;
}

export function MorningHorizon() {
  return <Image unoptimized className="morning-horizon" alt="" aria-hidden="true"
    src={mastheadAsset("received-horizon.svg")} width={640} height={128} loading="eager" />;
}
