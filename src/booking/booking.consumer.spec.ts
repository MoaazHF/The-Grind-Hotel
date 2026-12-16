import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { createTransport } from 'nodemailer';
import { BookingProcessor } from './booking.consumer';
import { BookingConfirmationEmailJob } from './types/booking-confirmation-email-job.type';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('BookingProcessor', () => {
  it('sends an escaped confirmation to the person who booked', async () => {
    const sendMail = jest.fn();
    jest.mocked(createTransport).mockReturnValue({ sendMail } as never);

    await new BookingProcessor(new ConfigService()).process({
      data: {
        bookingId: 7,
        recipientEmail: 'guest@mail.com',
        userFullName: '<a href="http://evil.test">x</a>',
      },
    } as Job<BookingConfirmationEmailJob>);

    const [mail] = sendMail.mock.calls[0] as [{ to: string; html: string }];
    expect(mail.to).toBe('guest@mail.com');
    expect(mail.html).not.toContain('<a href');
    expect(mail.html).toContain('&#60;a href');
    expect(mail.html).toContain('<h1 style='); // the template itself is intact
  });
});
