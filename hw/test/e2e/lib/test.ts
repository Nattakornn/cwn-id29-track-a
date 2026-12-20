// test ที่ขยายจาก @playwright/test
//  - fixture `as(user)` : เปิด browser context ใหม่ต่อบัญชี (cookie ไม่ปนกัน) + ล็อกอินผ่าน UI + อัดวิดีโอ 960x540
//    ปิด context ให้เองตอนจบข้อ และแนบวิดีโอเป็น attachment `video-<user>-<n>`
//  - ทุกข้อ reset() เองใน beforeEach ของ spec (ห้ามใช้ beforeAll ส่งข้อมูลข้ามข้อ · D03-01)
import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { VIDEO_SIZE, VIEWPORT } from './env';
import { login, type User } from './helpers';

type Fixtures = {
  /** เปิดหน้าใหม่ของบัญชี `user` ที่ล็อกอินแล้ว (context แยก) */
  as: (user: User) => Promise<Page>;
};

export const test = base.extend<Fixtures>({
  as: async ({ browser, baseURL, locale, timezoneId }, use, testInfo) => {
    const opened: { user: User; context: BrowserContext; page: Page }[] = [];
    await use(async (user: User) => {
      const context = await browser.newContext({
        baseURL,
        locale,
        timezoneId,
        viewport: VIEWPORT,
        recordVideo: { dir: testInfo.outputDir, size: VIDEO_SIZE },
      });
      const page = await context.newPage();
      opened.push({ user, context, page });
      await login(page, user);
      return page;
    });
    let n = 0;
    for (const o of opened) {
      const video = o.page.video();
      await o.context.close();
      if (video) {
        n += 1;
        await testInfo.attach(`video-${o.user}-${n}`, { path: await video.path(), contentType: 'video/webm' }).catch(() => undefined);
      }
    }
  },
});

export { expect } from '@playwright/test';
