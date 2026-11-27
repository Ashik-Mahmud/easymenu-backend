import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ServiceRequestQueryDto } from './order.dto';

describe('ServiceRequestQueryDto', () => {
  it('converts the string false to a false boolean', () => {
    const query = plainToInstance(ServiceRequestQueryDto, {
      isResolved: 'false',
    });

    expect(query.isResolved).toBe(false);
    expect(validateSync(query)).toHaveLength(0);
  });
});
