import { init } from '@instantdb/react-native';
import schema from '../instant.schema';

const APP_ID =
  process.env.EXPO_PUBLIC_INSTANT_APP_ID ||
  '26da8858-773a-4173-ba42-b3654fcd5fe9';

const db = init({ appId: APP_ID, schema });

export default db;
