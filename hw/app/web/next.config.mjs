/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['pg'],
  // middleware อ่าน body ได้ 10 MB โดยค่าเริ่มต้น · ชุดถูกกติกาได้ถึง 30 ภาพ × 5 MB จึงต้องเท่ากับ client_max_body_size ของ NGINX (TC-G2-1)
  experimental: { middlewareClientMaxBodySize: '32mb' },
};

export default nextConfig;
