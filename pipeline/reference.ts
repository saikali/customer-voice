/** Loads the reference lists the pipeline needs. */
import { z } from "zod";
import { ProductAreaSchema, TopicSchema } from "@/lib/schemas";
import { readJson } from "./io";
import { PATHS } from "./paths";

export function loadReference() {
  const areas = readJson(PATHS.reference.productAreas, z.array(ProductAreaSchema));
  const topics = readJson(PATHS.reference.topics, z.array(TopicSchema));
  return { areas, topics, areaIds: new Set(areas.map((a) => a.id)), topicIds: new Set(topics.map((t) => t.id)) };
}
