'use strict';
const da = (process.env.DONATIONALERTS_CLIENT_ID || '').trim();
const ids = Object.freeze({
  tw: process.env.TWITCH_CLIENT_ID || 'ji7v84v5wyc4748jvn30s87xmvmsdk',
  yt: process.env.YOUTUBE_CLIENT_ID || '609815920120-0fu4eifm2vecqk0cjv24g522cnu3v1kq.apps.googleusercontent.com',
  da: /^[1-9]\d*$/.test(da) ? da : ''
});
const providers = {
  tw: ['https://id.twitch.tv/oauth2/authorize','https://id.twitch.tv/oauth2/token'],
  yt: ['https://accounts.google.com/o/oauth2/v2/auth','https://oauth2.googleapis.com/token'],
  da: ['https://www.donationalerts.com/oauth/authorize','https://www.donationalerts.com/oauth/token']
};
function scopes(s,c) {
  if(s==='yt') return ['https://www.googleapis.com/auth/youtube.readonly'];
  if(s==='da') return ['oauth-user-show','oauth-donation-index'];
  if(s!=='tw') throw Error('Platform');
  return ['user:read:chat',c.follows&&'moderator:read:followers',c.subs&&'channel:read:subscriptions',c.bits&&'bits:read',c.manage?'channel:manage:redemptions':c.rewards&&'channel:read:redemptions'].filter(Boolean);
}
module.exports={ids,providers,scopes};
