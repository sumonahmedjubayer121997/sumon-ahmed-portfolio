import { defaultContext } from '../server/context';
import { journal } from '../server/endpoints';

export function GET(request: Request): Promise<Response> {
  return journal(request, defaultContext());
}
