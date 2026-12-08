import { defaultContext } from '../server/context';
import { overview } from '../server/endpoints';

export function GET(request: Request): Promise<Response> {
  return overview(request, defaultContext());
}
