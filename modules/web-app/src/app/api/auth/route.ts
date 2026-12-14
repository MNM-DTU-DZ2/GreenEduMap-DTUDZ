import { NextResponse, type NextRequest } from "next/server";

const gateway = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4500";

async function profileFor(token: string) {
  return fetch(`${gateway}/api/v1/auth/me`, {
    cache: "no-store", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
  });
}

function webUser(user: { full_name?: string; username?: string; email: string; role: string; phone?: string }) {
  return { ...user, ho_va_ten: user.full_name || user.username || user.email, vai_tro: user.role, so_dien_thoai: user.phone };
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get("token")?.value;
  if (!token) return NextResponse.json({ error: "Bạn chưa đăng nhập" }, { status: 401 });
  try {
    const profile = await profileFor(token);
    if (!profile.ok) return NextResponse.json({ error: "Không tải được phiên đăng nhập" }, { status: profile.status });
    return NextResponse.json({ user: webUser(await profile.json()) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Dịch vụ đăng nhập gián đoạn" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const { action, email, mat_khau, password, ho_va_ten, so_dien_thoai, username } = await request.json();
    if (!["login", "register"].includes(action) || typeof email !== "string" || typeof (mat_khau ?? password) !== "string") {
      return NextResponse.json({ error: "Thông tin đăng nhập không hợp lệ" }, { status: 400 });
    }
    if (action === "register") {
      const register = await fetch(`${gateway}/api/v1/auth/register`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password: mat_khau ?? password, full_name: ho_va_ten, phone: so_dien_thoai, username }),
        signal: AbortSignal.timeout(8000),
      });
      if (!register.ok) {
        const { detail } = await register.json().catch(() => ({}));
        const error = detail === "Email already registered" ? "Email này đã được đăng ký."
          : detail === "Username already taken" ? "Tên người dùng đã được sử dụng."
          : register.status === 422 ? "Kiểm tra lại địa chỉ email và mật khẩu (ít nhất 8 ký tự)."
          : "Không đăng ký được tài khoản.";
        return NextResponse.json({ error }, { status: register.status });
      }
    }
    const login = await fetch(`${gateway}/api/v1/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password: mat_khau ?? password }), signal: AbortSignal.timeout(8000),
    });
    if (!login.ok) {
      const error = action === "register" ? "Tài khoản đã được tạo. Vui lòng thử đăng nhập."
        : login.status === 401 ? "Email hoặc mật khẩu không đúng."
        : login.status === 403 ? "Tài khoản đã bị vô hiệu hóa." : "Không đăng nhập được.";
      return NextResponse.json({ error }, { status: login.status });
    }
    const tokens = await login.json();
    const profile = await profileFor(tokens.access_token);
    if (!profile.ok) return NextResponse.json({ error: "Không tải được thông tin tài khoản" }, { status: 502 });
    const user = await profile.json();
    const response = NextResponse.json({
      user: webUser(user),
      token: tokens.access_token,
    });
    response.cookies.set("token", tokens.access_token, {
      httpOnly: true, sameSite: "lax", secure: new URL(request.url).protocol === "https:",
      path: "/", maxAge: tokens.expires_in,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Dịch vụ đăng nhập gián đoạn" }, { status: 503 });
  }
}

export function DELETE() {
  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete("token");
  return response;
}
