import { defaultContext } from '../../server/context';
import { holdings } from '../../server/endpoints';

export function GET(request: Request): Promise<Response> {
  return holdings(request, defaultContext());
}
