import { i } from '@instantdb/react-native';

const _schema = i.schema({
  entities: {
    $users: i.entity({
      email: i.string().unique().indexed(),
    }),
    events: i.entity({
      eventId: i.string().unique().indexed(),
      slug: i.string().optional().unique().indexed(),
      title: i.string(),
      description: i.string().optional(),
      imageUrl: i.string().optional(),
      time: i.string().optional(),
      venue: i.string().optional(),
      durationMinutes: i.number().optional(),
      start: i.string().indexed(),
      end: i.string().optional(),
      url: i.string(),
      source: i.string().indexed(),
      sourceLabel: i.string(),
      category: i.string().indexed(),
      targetAudience: i.string().optional().indexed(),
      csfdRating: i.number().optional(),
      csfdUrl: i.string().optional(),
      iDivadloRating: i.number().optional(),
      iDivadloUrl: i.string().optional(),
      price: i.string().optional(),
      movieFormat: i.string().optional(),
      movieLanguage: i.string().optional(),
      movieAccessibility: i.string().optional(),
      isLongRunning: i.boolean().indexed(),
    }),
  },
});

type _AppSchema = typeof _schema;
interface AppSchema extends _AppSchema {}
const schema: AppSchema = _schema;

export type { AppSchema };
export default schema;
