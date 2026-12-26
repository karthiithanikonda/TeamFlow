import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'correct-horse-42';
const run = Date.now().toString(36);
const mailOf = (name: string) => `${name}.${run}@example.com`;

/** Every person gets their own browser profile. */
const newPerson = async (browser: Browser) => (await browser.newContext()).newPage();

/** Opens the newest link sent to this address, as a person would from their mailbox. */
async function openMail(page: Page, email: string, link: string) {
  await page.goto('/dev/inbox');
  await page.getByRole('listitem').filter({ hasText: `To ${email}` }).getByRole('link', { name: link }).first().click();
}

async function invite(admin: Page, email: string, role: string) {
  await admin.goto('/organization');
  await admin.getByRole('textbox', { name: 'Email' }).fill(email);
  await admin.getByRole('combobox', { name: 'Role', exact: true }).selectOption({ label: role });
  await admin.getByRole('button', { name: 'Send invitation' }).click();
  await expect(admin.getByText('Invitation sent')).toBeVisible();
}

async function acceptInvitation(page: Page, name: string, email: string) {
  await openMail(page, email, 'Accept invitation');
  await page.getByRole('link', { name: 'Create an account to accept' }).click();
  await page.getByLabel('Full name').fill(name);
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test('a company goes from registration to finished work', async ({ browser }) => {
  const [admin, manager, developer] = await Promise.all([newPerson(browser), newPerson(browser), newPerson(browser)]);
  const errors: string[] = [];
  for (const page of [admin, manager, developer]) page.on('pageerror', (error) => errors.push(error.message));

  await test.step('1. Admin registers', async () => {
    await admin.goto('/register');
    await admin.getByLabel('Full name').fill('Asha Admin');
    await admin.getByLabel('Email').fill(mailOf('asha'));
    await admin.getByLabel('Password').fill(PASSWORD);
    await admin.getByRole('button', { name: 'Create account' }).click();
    await expect(admin).not.toHaveURL(/register/);
    await openMail(admin, mailOf('asha'), 'Confirm email');
    await expect(admin.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  });

  await test.step('2. Admin creates an organization', async () => {
    await admin.goto('/organizations/new');
    await admin.getByLabel('Name', { exact: true }).fill(`Orbit ${run}`);
    await admin.getByRole('button', { name: 'Create organization' }).click();
    await expect(admin).toHaveURL(/dashboard/);
  });

  await test.step('3. Admin invites a manager and a developer', async () => {
    await invite(admin, mailOf('maya'), 'Project manager');
    await invite(admin, mailOf('dev'), 'Employee');
  });

  await test.step('4. They accept their invitations', async () => {
    await acceptInvitation(manager, 'Maya Manager', mailOf('maya'));
    await acceptInvitation(developer, 'Dev Kumar', mailOf('dev'));
  });

  let projectUrl = '';
  await test.step('5. Manager creates a project and adds the developer', async () => {
    await manager.goto('/projects');
    await manager.getByRole('button', { name: 'New project' }).first().click();
    const dialog = manager.getByRole('dialog');
    await dialog.getByLabel('Name', { exact: true }).fill('Launch website');
    await dialog.getByLabel('Status').selectOption({ label: 'Active' });
    await dialog.getByRole('button', { name: 'Create project' }).click();
    await expect(manager.getByRole('heading', { name: 'Launch website' })).toBeVisible();
    projectUrl = new URL(manager.url()).pathname.match(/\/projects\/[^/]+/)![0];
    await manager.goto(`${projectUrl}/members`);
    await manager.getByRole('combobox', { name: 'Person' }).selectOption({ label: 'Dev Kumar' });
    await manager.getByRole('button', { name: 'Add member' }).click();
    await expect(manager.getByRole('combobox', { name: 'Role of Dev Kumar' })).toBeVisible();
  });

  await test.step('6. Manager assigns a task', async () => {
    await manager.goto(`${projectUrl}/board`);
    await manager.getByRole('button', { name: 'Add task to To Do' }).click();
    const dialog = manager.getByRole('dialog');
    await dialog.getByLabel('Title').fill('Build the contact form');
    await dialog.getByLabel('Assignee').selectOption({ label: 'Dev Kumar' });
    await dialog.getByLabel('Due date').fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
    await dialog.getByLabel('Estimated hours').fill('6');
    await dialog.getByRole('button', { name: /task$/i }).click();
    await expect(manager.getByTestId('column-TODO').getByText('Build the contact form')).toBeVisible();
  });

  await test.step('7. Developer logs out and logs in again', async () => {
    await developer.getByRole('button', { name: /account|Dev Kumar/i }).first().click();
    await developer.getByRole('menuitem', { name: 'Log out' }).click();
    await developer.goto('/login');
    await developer.getByLabel('Email').fill(mailOf('dev'));
    await developer.getByLabel('Password').fill(PASSWORD);
    await developer.getByRole('button', { name: 'Log in' }).click();
    await expect(developer).toHaveURL(/dashboard/);
  });

  await test.step('8. Developer sees the assigned task', async () => {
    await expect(developer.getByText('Build the contact form').first()).toBeVisible();
    await developer.goto(`${projectUrl}/board`);
    await expect(developer.getByTestId('column-TODO').getByText('Build the contact form')).toBeVisible();
  });

  await test.step('9. Developer drags the task to In Progress', async () => {
    const card = (await developer.getByTestId('column-TODO').getByRole('button', { name: /Build the contact form/ }).boundingBox())!;
    const target = (await developer.getByTestId('column-IN_PROGRESS').boundingBox())!;
    await developer.mouse.move(card.x + card.width / 2, card.y + 20);
    await developer.mouse.down();
    await developer.mouse.move(card.x + card.width / 2 + 30, card.y + 30, { steps: 4 });
    await developer.mouse.move(target.x + target.width / 2, target.y + 80, { steps: 12 });
    const saved = developer.waitForResponse((response) => response.url().includes('/status') && response.request().method() === 'PATCH');
    await developer.mouse.up();
    expect((await saved).status()).toBe(200);
    await expect(developer.getByTestId('column-IN_PROGRESS').getByText('Build the contact form')).toBeVisible();
  });

  await test.step('10. Manager sees the change without reloading', async () => {
    await expect(manager.getByTestId('column-IN_PROGRESS').getByText('Build the contact form')).toBeVisible();
  });

  await test.step('11. They exchange messages in real time', async () => {
    await manager.goto(projectUrl);
    await manager.getByRole('link', { name: 'Chat' }).click();
    await expect(manager.getByRole('textbox', { name: 'Message' })).toBeVisible();
    await developer.goto(new URL(manager.url()).pathname);
    await developer.getByRole('textbox', { name: 'Message' }).fill('The form is almost finished.');
    await developer.keyboard.press('Enter');
    await expect(manager.getByRole('log').getByText('The form is almost finished.')).toBeVisible();
    await manager.getByRole('textbox', { name: 'Message' }).fill('Great, thank you!');
    await manager.keyboard.press('Enter');
    await expect(developer.getByRole('log').getByText('Great, thank you!')).toBeVisible();
  });

  await test.step('12. Notifications arrive', async () => {
    await developer.goto('/notifications');
    await expect(developer.getByText(/assigned you/).first()).toBeVisible();
    await manager.goto('/notifications');
    await expect(manager.getByText(/moved to In Progress/).first()).toBeVisible();
  });

  await test.step('13. Analytics show the stored numbers', async () => {
    await admin.goto('/analytics');
    await expect(admin.getByText('Pending tasks').locator('..')).toContainText('1');
    await expect(admin.getByText('Employees').locator('..')).toContainText('3');
  });

  expect(errors).toEqual([]);
});

test('strangers cannot open private pages', async ({ page }) => {
  for (const path of ['/dashboard', '/projects', '/admin']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  }
});
