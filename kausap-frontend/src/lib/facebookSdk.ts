export interface FacebookAuthResponse {
  accessToken: string;
  userID?: string;
  expiresIn?: number;
}

interface FacebookLoginResponse {
  status?: string;
  authResponse?: FacebookAuthResponse | null;
}

declare global {
  interface Window {
    FB?: {
      init(options: Record<string, unknown>): void;
      login(callback: (response: FacebookLoginResponse) => void, options: Record<string, unknown>): void;
      getLoginStatus(callback: (response: FacebookLoginResponse) => void): void;
    };
    fbAsyncInit?: () => void;
  }
}

const META_APP_ID = import.meta.env.VITE_META_APP_ID;
const META_CONFIG_ID = import.meta.env.VITE_META_CONFIG_ID;

export function loadFacebookSdk() {
  if (window.FB || document.getElementById("facebook-jssdk")) return;

  window.fbAsyncInit = function () {
    window.FB!.init({
      appId: META_APP_ID,
      cookie: true,
      xfbml: true,
      version: "v21.0",
    });
    console.log("✅ Facebook SDK initialized (App ID:", META_APP_ID, ")");
  };

  const js = document.createElement("script");
  js.id = "facebook-jssdk";
  js.src = "https://connect.facebook.net/en_US/sdk.js";
  document.head.appendChild(js);
}

loadFacebookSdk();

export function loginWithFacebook() {
  return new Promise<FacebookAuthResponse>((resolve, reject) => {
    if (!META_APP_ID) {
      return reject(
        new Error(
          "VITE_META_APP_ID is missing in kausap-frontend/.env. Please add it and restart Vite.",
        ),
      );
    }

    if (!window.FB) {
      return reject(
        new Error(
          "Facebook SDK is still loading. Please try again in a few seconds.",
        ),
      );
    }

    // Use config_id for Business Apps; fallback to basic scope if not defined
    const loginOptions = META_CONFIG_ID
      ? { config_id: META_CONFIG_ID, response_type: "token" }
      : { scope: "public_profile,email" };

    const triggerLogin = () => {
      window.FB!.login((response) => {
        console.log("Meta Login Response:", response);

        if (response.authResponse?.accessToken) {
          resolve(response.authResponse);
        } else {
          const detail =
            response.status === "not_authorized"
              ? "Account not authorized for this developer app."
              : `Status: ${response.status || "cancelled"}`;
          reject(new Error(`Facebook login failed (${detail})`));
        }
      }, loginOptions);
    };

    // Check if the user already has a valid connected session to avoid overriding active tokens
    try {
      window.FB!.getLoginStatus((statusRes) => {
        if (statusRes.status === "connected" && statusRes.authResponse?.accessToken) {
          resolve(statusRes.authResponse);
        } else {
          triggerLogin();
        }
      });
    } catch {
      triggerLogin();
    }
  });
}
