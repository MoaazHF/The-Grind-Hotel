import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { createTransport } from 'nodemailer';
import { BookingProcessor } from './booking.consumer';
import { BookingConfirmationEmailJob } from './types/booking-confirmation-email-job.type';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('BookingProcessor', () => {
  it('sends the confirmation to the person who booked', async () => {
    const sendMail = jest.fn();
    jest.mocked(createTransport).mockReturnValue({ sendMail } as never);

    await new BookingProcessor(new ConfigService()).process({
      data: { bookingId: 7, recipientEmail: 'guest@mail.com' },
    } as Job<BookingConfirmationEmailJob>);

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'guest@mail.com' }),
    );
  });
});
