package com.olonsocietyacademy.lockdown;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONObject;
import java.net.URL;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

final class Pairing {
 private static final String ALIAS="olfx.lockdown.device.v1";
 private static final String ENDPOINT="https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-lockdown-pair";
 private static SharedPreferences prefs(Context c){return c.getSharedPreferences("device_pair",Context.MODE_PRIVATE);}
 static boolean paired(Context c){return prefs(c).contains("ciphertext");}
 private static SecretKey key()throws Exception{
  KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
  if(!store.containsAlias(ALIAS)){
   KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
   gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());gen.generateKey();
  }
  return (SecretKey)store.getKey(ALIAS,null);
 }
 private static void save(Context c,String token)throws Exception{
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
  String value=Base64.encodeToString(cipher.doFinal(token.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
  String iv=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP);
  if(!prefs(c).edit().putString("ciphertext",value).putString("iv",iv).commit())throw new Exception("No se guardó el vínculo; revócalo en el portal.");
 }
 private static String token(Context c)throws Exception{
  if(!paired(c))throw new Exception("No vinculado");
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
  cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(prefs(c).getString("iv",""),Base64.NO_WRAP)));
  return new String(cipher.doFinal(Base64.decode(prefs(c).getString("ciphertext",""),Base64.NO_WRAP)),StandardCharsets.UTF_8);
 }
 private static JSONObject call(Context c,JSONObject body)throws Exception{
  HttpsURLConnection conn=(HttpsURLConnection)new URL(ENDPOINT).openConnection();
  try{
   conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(12000);conn.setReadTimeout(12000);conn.setRequestMethod("POST");conn.setDoOutput(true);conn.setRequestProperty("Content-Type","application/json");
   try(java.io.OutputStream stream=conn.getOutputStream()){stream.write(body.toString().getBytes(StandardCharsets.UTF_8));}
   int status=conn.getResponseCode();
   if(status==401&&"report".equals(body.optString("action"))){prefs(c).edit().clear().commit();throw new Exception("Vínculo revocado");}
   if(status!=200)throw new Exception("Código vencido, inválido o Virginia no disponible.");
   try(InputStream in=conn.getInputStream();java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){byte[] buf=new byte[1024];int n;while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>4096)throw new Exception("Respuesta no válida");}return new JSONObject(out.toString("UTF-8"));}
  }finally{conn.disconnect();}
 }
 static void claim(Context c,String code)throws Exception{
  if(paired(c)||!code.matches("[0-9a-f]{64}"))throw new Exception("Código no válido o dispositivo ya vinculado.");
  JSONObject result=call(c,new JSONObject().put("action","claim").put("code",code).put("platform","android"));
  String token=result.optString("device_token");if(!token.matches("[0-9a-f]{64}"))throw new Exception("Vínculo no confirmado.");
  save(c,token);
 }
 static void report(Context c,boolean permission)throws Exception{
  call(c,new JSONObject().put("action","report").put("device_token",token(c)).put("permission_granted",permission).put("active_until",System.currentTimeMillis()+LockState.remaining(c)));
 }
}