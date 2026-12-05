import { z } from 'zod';
import { safeUrl } from '../model/inline.js';
import { checkStylePath } from '../model/stylepath.js';
import {
  ASPECTS,
  COUNTER_FORMATS,
  FEATURE_KEYS,
  LAYOUTS,
  PRINT_NOTES,
  TRANSITIONS,
} from '../model/types.js';

const id = z
  .string()
  .regex(
    /^[A-Za-z][\w-]*$/,
    'ids must start with a letter and contain only letters, digits, "-" and "_"',
  );
const inline = z.string().describe('Inline Markdown (raw HTML is shown as text)');
const blockBase = {
  id: id.optional(),
  fragment: z.boolean().optional().describe('Reveal this block as a step'),
};

const imageSrc = z
  .string()
  .min(1)
  .refine((v) => {
    const u = safeUrl(v, { allowMailto: false });
    return u !== null && !/^mailto:/i.test(u);
  }, 'image src must be an http(s) URL or a relative path (javascript:, data: and other schemes are not allowed)');

export const headingSchema = z.object({
  type: z.literal('heading'),
  ...blockBase,
  text: inline,
  level: z.number().int().min(1).max(6).optional(),
});
export const textSchema = z.object({ type: z.literal('text'), ...blockBase, text: inline });
export const listSchema = z.object({
  type: z.literal('list'),
  ...blockBase,
  items: z.array(inline).min(1, 'a list needs at least one item'),
  ordered: z.boolean().optional(),
  fragments: z.boolean().optional().describe('Reveal each item as its own step'),
});
export const codeSchema = z.object({
  type: z.literal('code'),
  ...blockBase,
  code: z.string(),
  lang: z
    .string()
    .regex(/^[\w+#.-]+$/, 'lang must be a simple language name')
    .optional(),
});
export const imageSchema = z.object({
  type: z.literal('image'),
  ...blockBase,
  src: imageSrc,
  alt: z.string().describe('Required alternative text; use "" for purely decorative images'),
  caption: inline.optional(),
  fit: z.enum(['contain', 'cover']).optional(),
});
export const quoteSchema = z.object({
  type: z.literal('quote'),
  ...blockBase,
  text: inline,
  cite: inline.optional(),
});

export const leafBlockSchema = z.discriminatedUnion('type', [
  headingSchema,
  textSchema,
  listSchema,
  codeSchema,
  imageSchema,
  quoteSchema,
]);

export const columnsSchema = z.object({
  type: z.literal('columns'),
  ...blockBase,
  columns: z
    .array(z.array(leafBlockSchema))
    .min(2, 'columns needs 2 to 4 columns')
    .max(4, 'columns needs 2 to 4 columns'),
});

export const blockSchema = z.discriminatedUnion('type', [
  headingSchema,
  textSchema,
  listSchema,
  codeSchema,
  imageSchema,
  quoteSchema,
  columnsSchema,
]);

const toggle = <T extends z.ZodRawShape>(shape: T) =>
  z.union([z.boolean(), z.object({ enabled: z.boolean().optional(), ...shape })]);

export const featuresSchema = z.object({
  progress: toggle({ hideOnFirst: z.boolean().optional() }).optional(),
  verticalIndicator: toggle({}).optional(),
  counter: toggle({ format: z.enum(COUNTER_FORMATS).optional() }).optional(),
  timing: toggle({
    wordsPerMinute: z.number().positive().max(1000).optional(),
    secondsPerSlide: z.number().min(0).max(3600).optional(),
  }).optional(),
  sectionLabel: toggle({}).optional(),
  print: z
    .object({
      backgrounds: z.boolean().optional(),
      pageNumbers: z.boolean().optional(),
      notes: z.enum(PRINT_NOTES).optional(),
    })
    .optional(),
});

const slideFeaturesSchema = z.object(
  Object.fromEntries(FEATURE_KEYS.map((k) => [k, z.boolean().optional()])) as Record<
    (typeof FEATURE_KEYS)[number],
    z.ZodOptional<z.ZodBoolean>
  >,
);

const slideBase = {
  id: id.optional(),
  title: z.string().optional(),
  layout: z.enum(LAYOUTS).optional(),
  blocks: z.array(blockSchema).optional(),
  notes: inline.optional().describe('Speaker notes (inline Markdown)'),
  transition: z.enum(TRANSITIONS).optional(),
  duration: z.number().positive().optional().describe('Presenting time for this slide in seconds'),
  features: slideFeaturesSchema.optional(),
};

export const childSlideSchema = z.object({
  ...slideBase,
  children: z
    .array(z.unknown())
    .max(0, 'nesting deeper than 2 levels is not supported (child slides cannot have children)')
    .optional(),
});

export const slideSchema = z.object({
  ...slideBase,
  children: z.array(childSlideSchema).optional(),
});

export const metaSchema = z.object({
  title: z.string().optional(),
  author: z.string().optional(),
  theme: z
    .string()
    .superRefine((v, ctx) => {
      const r = checkStylePath(v);
      if (!r.ok) ctx.addIssue({ code: 'custom', message: r.reason });
    })
    .optional(),
  aspect: z.enum(ASPECTS).optional(),
  lang: z
    .string()
    .regex(
      /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/,
      'lang must be a BCP 47 tag such as "en" or "zh-Hant"',
    )
    .optional(),
  transition: z.enum(TRANSITIONS).optional(),
});

export const deckSchema = z.object({
  $schema: z.string().optional(),
  version: z.literal(1),
  meta: metaSchema.optional(),
  features: featuresSchema.optional(),
  slides: z.array(slideSchema).min(1, 'deck has no slides'),
});

export type DeckInput = z.input<typeof deckSchema>;
export type SlideInput = z.input<typeof slideSchema>;
export type BlockInput = z.input<typeof blockSchema>;
export type FeaturesSchemaInput = z.input<typeof featuresSchema>;

/** JSON Schema (draft 2020-12) for editor autocomplete via `$schema`. */
export function deckJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(deckSchema, { io: 'input', unrepresentable: 'any' }) as Record<
    string,
    unknown
  >;
  return {
    ...schema,
    $id: 'https://unpkg.com/@gracesoft/lectern/dist/schema.json',
    title: 'GraceSoft Lectern deck',
  };
}

/** Known keys per object kind, used to warn (not fail) on unknown keys. */
export const KNOWN_KEYS = {
  deck: Object.keys(deckSchema.shape),
  meta: Object.keys(metaSchema.shape),
  features: Object.keys(featuresSchema.shape),
  slide: Object.keys(slideSchema.shape),
  block: {
    heading: Object.keys(headingSchema.shape),
    text: Object.keys(textSchema.shape),
    list: Object.keys(listSchema.shape),
    code: Object.keys(codeSchema.shape),
    image: Object.keys(imageSchema.shape),
    quote: Object.keys(quoteSchema.shape),
    columns: Object.keys(columnsSchema.shape),
  } as Record<string, string[]>,
};
