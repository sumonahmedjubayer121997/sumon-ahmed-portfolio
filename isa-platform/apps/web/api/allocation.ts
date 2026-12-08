import { defaultContext } from '../server/context';
import { allocation } from '../server/endpoints';

export function GET(request: Request): Promise<Response> {
  return allocation(request, defaultContext());
}
