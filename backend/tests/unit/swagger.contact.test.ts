/**
 * The API docs' contact address must be one that receives mail. yiglychecker.com is not a
 * registered domain, so support@yiglychecker.com bounced; every client uses
 * support@kharagedition.com.
 */
import { openApiSpec } from '../../src/config/swagger';

describe('API docs contact', () => {
  it('uses the routed support address', () => {
    expect(openApiSpec.info.contact?.email).toBe('support@kharagedition.com');
  });

  it('mentions no address at the unregistered yiglychecker.com domain except the dev-only sample user', () => {
    const json = JSON.stringify(openApiSpec);
    const addresses = json.match(/[a-z0-9._-]+@yiglychecker\.com/gi) ?? [];
    expect(addresses.filter((a) => a.toLowerCase() !== 'dev@yiglychecker.com')).toEqual([]);
  });
});
