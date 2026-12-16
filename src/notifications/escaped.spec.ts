import { escaped } from './escaped';

describe('escaped', () => {
  it('escapes values but keeps the template itself', () => {
    const name = `<a href="http://evil.test">Tom & 'Jerry'</a>`;
    expect(escaped`<h1>Hello ${name}, seat ${7}</h1>`).toBe(
      '<h1>Hello &#60;a href=&#34;http://evil.test&#34;&#62;Tom &#38; &#39;Jerry&#39;&#60;/a&#62;, seat 7</h1>',
    );
  });
});
