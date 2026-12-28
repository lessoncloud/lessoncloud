import { TERMS_VERSION } from '../../../../lib/legal';
import { AppError } from '../../lib/errors';

/** Sign-up needs the current Terms of Service ticked; an old or missing version is refused. */
export function requireTerms(version: string | undefined): void {
  if (version !== TERMS_VERSION)
    throw new AppError('Please accept the Terms of Service and Privacy Policy to continue.', {
      statusCode: 400,
      code: 'TERMS_REQUIRED',
    });
}
