import { defineSchedule, every, registerWorkflows } from "@lovable.dev/workflows-sdk";
import { treasurySync } from "./treasury-sync";

const treasurySchedule = defineSchedule({
  id: "treasury-sync",
  workflow: treasurySync,
  cadence: every({ minutes: 5 }),
  timeZone: "UTC",
  input: {},
  overlapPolicy: "skip",
});

export default registerWorkflows({ workflows: [treasurySync], triggers: [treasurySchedule] });
