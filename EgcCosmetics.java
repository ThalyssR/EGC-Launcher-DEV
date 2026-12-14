package egc.cosmetics;

import java.lang.instrument.*;
import java.lang.reflect.*;
import java.nio.file.*;
import java.security.ProtectionDomain;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;
import egc.renderlib.asm.*;

/** Client-side appearance layer for SkinManager, including Fabric's intermediary names. */
public final class EgcCosmetics implements ClassFileTransformer {
    private static final String PROFILE = "Lcom/mojang/authlib/GameProfile;";
    private static final String LAYERS = "com.mojang.authlib.minecraft.MinecraftProfileTextures";
    public static void premain(String options, Instrumentation api) {
        api.addTransformer(new EgcCosmetics());
    }

    public byte[] transform(ClassLoader loader, String name, Class<?> type, ProtectionDomain domain, byte[] data) {
        if (name == null || name.contains("/") && !name.startsWith("net/minecraft/")) return null;
        try {
            ClassReader reader = new ClassReader(data);
            ClassWriter output = new ClassWriter(reader, ClassWriter.COMPUTE_MAXS);
            boolean[] hit = new boolean[4];
            reader.accept(new ClassVisitor(Opcodes.ASM9, output) {
                public MethodVisitor visitMethod(int access, String method, String desc, String signature, String[] exceptions) {
                    MethodVisitor base = super.visitMethod(access,method,desc,signature,exceptions);
                    if (desc.startsWith("(Ljava/util/UUID;Lcom/mojang/authlib/minecraft/MinecraftProfileTextures;)"))
                        hit[0] = true;
                    // Legacy SkinManager (Forge, Fabric and vanilla 1.20.1).
                    if (desc.startsWith("(Lcom/mojang/authlib/minecraft/MinecraftProfileTexture;")) hit[2]=true;
                    if ((access & Opcodes.ACC_STATIC)==0 && desc.startsWith("("+PROFILE) && desc.endsWith(")V")) {
                        return new MethodVisitor(Opcodes.ASM9,base) {
                            public void visitMethodInsn(int op,String owner,String name,String sig,boolean itf) {
                                super.visitMethodInsn(op,owner,name,sig,itf);
                                if (owner.equals("com/mojang/authlib/minecraft/MinecraftSessionService") &&
                                    sig.equals("("+PROFILE+"Z)Ljava/util/Map;")) {
                                    hit[3]=true;
                                    super.visitVarInsn(Opcodes.ALOAD,1);
                                    super.visitMethodInsn(Opcodes.INVOKESTATIC,"egc/cosmetics/EgcCosmetics","legacy",
                                        "(Ljava/util/Map;Ljava/lang/Object;)Ljava/util/Map;",false);
                                }
                            }
                        };
                    }
                    if ((access & Opcodes.ACC_STATIC) != 0 || !desc.startsWith("("+PROFILE) || !desc.endsWith(")Ljava/util/function/Supplier;"))
                        return base;
                    hit[1] = true;
                    return new MethodVisitor(Opcodes.ASM9,base) {
                        public void visitInsn(int op) {
                            if (op == Opcodes.ARETURN) {
                                visitVarInsn(Opcodes.ALOAD,0);
                                visitVarInsn(Opcodes.ALOAD,1);
                                visitMethodInsn(Opcodes.INVOKESTATIC,"egc/cosmetics/EgcCosmetics","overlay",
                                  "(Ljava/util/function/Supplier;Ljava/lang/Object;Ljava/lang/Object;)Ljava/util/function/Supplier;",false);
                            }
                            super.visitInsn(op);
                        }
                    };
                }
            },0);
            if ((hit[0] && hit[1]) || (hit[2] && hit[3])) {
                System.err.println("[EGC] SkinManager "+(hit[3]?"legacy":"modern")+" / "+name);
                return output.toByteArray();
            }
            return null;
        } catch (RuntimeException unavailable) { return null; }
    }

    private static Object makeTexture(Class<?> texture,String file) throws ReflectiveOperationException {
        String[] parts=file.split("[.]");
        String url="http://127.0.0.1:"+Integer.parseInt(System.getProperty("egc.port"))+"/egc-texture/"+parts[2];
        return texture.getConstructor(String.class,Map.class).newInstance(url,Collections.singletonMap("model",parts[1]));
    }

    public static Map<?,?> legacy(Map<?,?> original,Object profile) {
        try {
            UUID id=(UUID)profile.getClass().getMethod("getId").invoke(profile);
            if (id==null) return original;
            String file=skins.get(id.toString().replace("-","")+".");
            if (file==null) return original;
            ClassLoader loader=profile.getClass().getClassLoader();
            Class<?> texture=loader.loadClass("com.mojang.authlib.minecraft.MinecraftProfileTexture");
            Object skin=loader.loadClass(texture.getName()+"$Type").getField("SKIN").get(null);
            Map<Object,Object> copy=new HashMap<>(original);
            copy.put(skin,makeTexture(texture,file));
            return copy;
        } catch (ReflectiveOperationException | RuntimeException e) {return original;}
    }

    public static Supplier<?> overlay(Supplier<?> original, Object manager, Object profile) {
        try {
            Method id;
            try { id=profile.getClass().getMethod("id"); }
            catch (NoSuchMethodException legacy) { id=profile.getClass().getMethod("getId"); }
            UUID uuid=(UUID)id.invoke(profile);
            if (uuid==null) return original;
            String prefix=uuid.toString().replace("-","")+".";
            return new Supplier<Object>() {
                private long next;
                private String active="";
                private CompletableFuture<?> layer;
                public Object get() {
                    long now=System.currentTimeMillis();
                    if (now>=next) {
                        next=now+2000;
                        String skin=skins.getOrDefault(prefix,"");
                        if (!active.equals(skin)) {
                            active=skin;
                            layer=skin.isEmpty()?null:load(manager,uuid,skin);
                        }
                    }
                    if (layer!=null && layer.isDone() && !layer.isCompletedExceptionally()) {
                        Object skin=layer.getNow(null);
                        if (skin!=null) return skin;
                    }
                    return original.get();
                }
            };
        } catch (ReflectiveOperationException ex) { return original; }
    }

    private static volatile Map<String,String> skins=Collections.emptyMap();
    private static void refresh(String path) {
        Map<String,String> updated=new HashMap<>();
        try (DirectoryStream<Path> files=Files.newDirectoryStream(Paths.get(path),"*.png")) {
            for(Path p:files) {
                String key=p.getFileName().toString();
                if(key.matches("[a-f0-9]{32}[.](slim|classic)[.][a-f0-9]{64}[.]png"))
                    updated.put(key.substring(0,33),key);
            }
            skins=updated;
        } catch (java.io.IOException ignored) {}
    }
    static {
        String path=System.getProperty("egc.cosmetics");
        if (path!=null) {
            refresh(path);
            Thread worker=new Thread(()->{
                while (!Thread.currentThread().isInterrupted()) {
                    refresh(path);
                    try { Thread.sleep(1500); } catch (InterruptedException stop) {return;}
                }
            },"EGC cosmetics");
            worker.setDaemon(true);
            worker.start();
        }
    }

    private static CompletableFuture<?> load(Object manager, UUID id, String file) {
        try {
            ClassLoader cl=manager.getClass().getClassLoader();
            Class<?> layers=cl.loadClass(LAYERS);
            Class<?> texture=cl.loadClass("com.mojang.authlib.minecraft.MinecraftProfileTexture");
            Class<?> state=cl.loadClass("com.mojang.authlib.SignatureState");
            Object body=makeTexture(texture,file);
            Object textures=layers.getConstructor(texture,texture,texture,state).newInstance(body,null,null,state.getField("UNSIGNED").get(null));
            for(Method m:manager.getClass().getDeclaredMethods()){
                if(Arrays.equals(m.getParameterTypes(),new Class<?>[]{UUID.class,layers}) && CompletableFuture.class.isAssignableFrom(m.getReturnType())){
                    m.setAccessible(true);
                    return (CompletableFuture<?>)m.invoke(manager,id,textures);
                }
            }
        } catch (ReflectiveOperationException | RuntimeException e) {
            System.err.println("EGC cosmetic layer unavailable: "+e.getClass().getSimpleName());
        }
        return null;
    }
}
