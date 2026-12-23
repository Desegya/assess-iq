// app.json holds the settings. This adds the one that depends on the Google client ID.
module.exports = ({ config }) => {
  const google = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
  if (!google) return config
  // iPhones return from Google through the client ID written backwards
  const iosUrlScheme = google.split('.').reverse().join('.')
  return {
    ...config,
    plugins: [...config.plugins, ['@react-native-google-signin/google-signin', { iosUrlScheme }]],
  }
}
