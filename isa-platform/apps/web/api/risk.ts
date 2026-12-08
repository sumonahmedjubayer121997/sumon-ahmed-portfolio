import { defaultContext } from '../server/context';
import { risk } from '../server/endpoints';

export function GET(request: Request): Promise<Response> {
  return risk(request, defaultContext());
}
